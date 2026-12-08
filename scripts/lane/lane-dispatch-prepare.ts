import path from 'node:path'
import { agent_argv, type AgentArgv, type AgentArgvResult } from '#scripts/agent/agent-argv'
import type { Rejected } from '#scripts/agent/agent-provider'
import { agent_role_profile, type AgentProfile } from '#scripts/agent/agent-role-profile'
import { agent_worker_profile, type WorkerResult } from '#scripts/agent/agent-worker-profile'
import { api_outage } from '#scripts/agent/api-outage'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { git_command } from '#scripts/git/git-command'
import { issue_pickup_refusal } from '#scripts/issue/issue-pickup-refusal'
import { run_ending } from '#scripts/run/run-ending'
import type { DependencyWait } from './lane-dispatch-dependency'
import { lane_dispatch_log } from './lane-dispatch-log'
import type { DispatchReason } from './lane-ledger-schema-dispatch'
import type { LaneInfo } from './lane-registry'
import { lane_resume, type ResumePlan } from './lane-resume'
import { lane_transition_guards } from './lane-transition-guards'
import { lane_transition_table } from './lane-transition-table'

const WAIT_KIND: DependencyWait['kind'] = 'dependency-wait'

type Prepared =
	| DependencyWait
	| {
			kind: 'prepared'
			invocation: string
			argv: AgentArgv
			profile: AgentProfile
			resumed_from: string | undefined
			reason: DispatchReason
	  }
	| { kind: 'rejected'; note: string }

type RoutedProfile = Rejected | { kind: 'profile'; profile: AgentProfile; reason: DispatchReason }

// Build the argv the plan calls for: a resume carries the stored session id, a fresh start does not.
// Both run the same profile diagnostics under the already-resolved profile, so a resume is refused for
// exactly the reasons a fresh dispatch is.
function built_for(plan: ResumePlan, profile: AgentProfile, lane: LaneInfo): AgentArgvResult {
	if (plan.kind === 'resume') {
		return agent_argv.with_resume_in(plan.invocation, profile, plan.session_id, lane.directory)
	}

	return agent_argv.with_profile_in(plan.invocation, profile, lane.directory)
}

// The Issue body `josh.worker.route` reads; `undefined` when the read fails, which keeps the default.
async function issue_body(issue: string): Promise<string | undefined> {
	const body = await git_gh_command.issue_get_body_classified(issue)

	return body.kind === 'read' ? body.text : undefined
}

type Resolved = Extract<WorkerResult, { kind: 'worker' }>

// Whether routing chose a profile other than the default: an unlabelled Issue already reads as the
// default, and a stored default would pin it there past a failed body read.
function is_routed_away(worker: Resolved): boolean {
	return worker.settings.route && worker.worker.name !== worker.settings.default
}

// joshuafolkken/kit#8760: a routed profile is stored as the Issue's `worker:<name>` label, the one
// place the cut relaunch's ship cap and the escalation read the profile from. `undefined` where the
// Issue already carries a label or routing kept the default; a refusal where the label cannot be
// written.
async function stored(lane: LaneInfo, worker: Resolved): Promise<Rejected | undefined> {
	if (!is_routed_away(worker)) return undefined

	const labels = await git_gh_issue_write.read_label_names(lane.issue)
	const is_unlabelled = !labels?.some((name) => name.startsWith(agent_worker_profile.LABEL_PREFIX))
	if (!is_unlabelled) return undefined

	const label = `${agent_worker_profile.LABEL_PREFIX}${worker.worker.name}`
	const write = await git_gh_issue_write.issue_apply_label(lane.issue, label)

	return write.is_applied
		? undefined
		: { kind: 'rejected', note: `could not store ${label}: ${write.reason}` }
}

function from_environment(): RoutedProfile {
	const result = agent_role_profile.resolve(agent_role_profile.WORKER)

	return result.kind === 'rejected' ? result : { ...result, reason: 'environment' }
}

// **The worker profile the lane's Issue selects, where the repository opts into `josh.worker`**.
// The Issue's `worker:<name>` label (else the configured default) wins over `JOSH_WORKER_MODEL` /
// `JOSH_WORKER_EFFORT`; a repository without the setting resolves the worker from the environment as
// before and never reads the labels. `record_output` keeps the chosen profile in the lane's `.env`,
// which a cut relaunch resumes on.
// The answer also says why (joshuafolkken/kit#8815), which the lane ledger's `dispatch` row keeps.
// **The launch reads `josh.*` from the primary checkout, never from the lane's tree**
// (joshuafolkken/kit#9576): a lane's uncommitted setting is its work under test, and reading it here let
// an Issue whose change fails the profile check refuse its own relaunch on every retry. Outside a
// linked work tree the common directory's parent is the lane's own checkout, as before.
async function settings_directory(lane: LaneInfo): Promise<string> {
	const [, common] = await git_command.git_directories()

	return common === undefined ? lane.directory : path.dirname(common)
}

async function worker_profile(lane: LaneInfo): Promise<RoutedProfile> {
	const worker = await agent_worker_profile.resolve(
		await settings_directory(lane),
		async () => await git_gh_issue_write.read_label_names(lane.issue),
		async () => await issue_body(lane.issue),
	)

	if (worker.kind === 'rejected') return worker
	if (worker.kind === 'unset') return from_environment()

	const { reason } = worker

	return (await stored(lane, worker)) ?? { kind: 'profile', profile: worker.worker.agent, reason }
}

// **The re-dispatch decides resume-or-fresh from the lane's own exit record**.
// The record is read from the log the previous dispatch of this lane wrote — a first dispatch finds
// none and starts fresh, an `outage` ending with a session id resumes it. The provider is resolved
// first because the resume mechanism is Claude Code's, and an OpenAI lane falls back to fresh. **A
// fresh dispatch never reads the record**: a person restarting a child (`lane:restart`) wants a new
// session that reads the Issue from the start, whatever the previous one ended on.
async function prepared_for(lane: LaneInfo, is_fresh: boolean): Promise<Prepared> {
	const resolved = await worker_profile(lane)

	if (resolved.kind === 'rejected') return resolved

	const record = is_fresh
		? undefined
		: run_ending.read_exit(lane_dispatch_log.default_log_path(lane))
	const plan = lane_resume.plan(lane.issue, record, resolved.profile.provider)
	const built = built_for(plan, resolved.profile, lane)

	if (built.kind === 'rejected') return built
	const resumed_from = plan.kind === 'resume' ? plan.session_id : undefined

	return {
		kind: 'prepared',
		invocation: plan.invocation,
		argv: built.argv,
		profile: built.profile,
		resumed_from,
		reason: resolved.reason,
	}
}

function is_cut_off(lane: LaneInfo): boolean {
	const record = run_ending.read_exit(lane_dispatch_log.default_log_path(lane))

	return record !== undefined && api_outage.is_outage(record)
}

// **The last check that keeps an unattended pickup off an issue its labels refuse**
// (joshuafolkken/kit#9234). Only a start is refused: a person's `lane:restart` and the re-dispatch of
// a run an outage cut off both continue what already began — though backlogrun's own offers refuse
// that issue before they reach here. It is a wait, because a failed launch would stall the issue and
// end the run. Labels that cannot be read refuse nothing: the pool and
// `run:add` have already read them. It comes before the profile, which can store a label.
async function pickup_wait(lane: LaneInfo, is_fresh: boolean): Promise<DependencyWait | undefined> {
	if (is_fresh || is_cut_off(lane)) return undefined

	const labels = (await git_gh_issue_write.read_label_names(lane.issue)) ?? []
	const reason = issue_pickup_refusal.refusal_text(labels, Number(lane.issue))

	return reason === undefined ? undefined : { kind: WAIT_KIND, reason }
}

// **A dispatch is the table's `launch`, or `restart` for a fresh one, and is refused on its guards**
// (joshuafolkken/kit#8777): a lane whose branch or work tree is gone has nowhere for a child to run.
//
// **A live handed-off child is a wait, not a failure** (joshuafolkken/kit#9230): the issue is running,
// and a failed launch would stall it.
async function prepared(lane: LaneInfo, is_fresh: boolean): Promise<Prepared> {
	const event = is_fresh ? 'restart' : 'launch'
	const found = await lane_transition_guards.blocked(event, lane.issue)

	if (found === undefined) {
		return (await pickup_wait(lane, is_fresh)) ?? (await prepared_for(lane, is_fresh))
	}

	return found.guard === lane_transition_table.GUARD.NO_HANDED_CHILD
		? { kind: WAIT_KIND, reason: found.reason }
		: { kind: 'rejected', note: found.reason }
}

type Unprepared = Exclude<Prepared, { kind: 'prepared' }>

interface FailedStart {
	kind: 'failed'
	lane: LaneInfo
	log_path: string
	note: string
}

/** What a dispatch that could not be prepared answers: its wait as it is, a rejection as a failure. */
function refused(lane: LaneInfo, built: Unprepared): DependencyWait | FailedStart {
	if (built.kind === WAIT_KIND) return built

	const log_path = lane_dispatch_log.default_log_path(lane)

	return { kind: 'failed', lane, log_path, note: built.note }
}

const lane_dispatch_prepare = { prepared, refused }

export type { Prepared }
export { lane_dispatch_prepare }
