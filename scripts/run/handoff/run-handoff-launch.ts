import { agent_argv, type AgentArgvResult } from '#scripts/agent/agent-argv'
import {
	agent_role_profile,
	type AgentEnvironment,
	type AgentProvider,
	type AgentRole,
} from '#scripts/agent/agent-role-profile'
import { agent_safe_text } from '#scripts/agent/agent-safe-text'
import { backlogrun_launch } from '#scripts/backlog/backlogrun-launch'
import { durable_state } from '#scripts/josh/durable-state'
import { JOSH_TMP_DIRECTORY } from '#scripts/lib/josh-temporary-directory'
import type { LaunchRequest } from '#scripts/run/detached-launch'
import { run_headless } from '#scripts/run/headless/run-headless'
import { run_headless_keys } from '#scripts/run/headless/run-headless-keys'
import type { WorkflowHandoff, WorkflowKeyword } from './run-handoff-args'
import { run_handoff_opening } from './run-handoff-opening'
import { run_handoff_route } from './run-handoff-route'
import { run_handoff_rules } from './run-handoff-rules'

// The child `josh run:handoff` starts: the role its keyword runs as, the prompt, the argv and the log.
//
// **The profile is the role's, never the main session's model.** The provider is the main session's own,
// so a consultation on Claude Code hands to a Claude child and one on Codex to a Codex child; the model
// and effort come from the role profile, resolved from an environment cleared of the session's keys
// exactly as `josh backlogrun` resolves its parent's (`backlogrun-launch.ts`).
//
// A profile on a consultation model is refused by `agent_role_profile.resolve` itself, as for every
// launcher: the child would be refused its `run:entry` and pointed back here (joshuafolkken/kit#5616).

type BuiltArgv = Extract<AgentArgvResult, { kind: 'argv' }>

interface HandoffChild {
	prompt: string
	role: AgentRole
	provider: AgentProvider
	cwd: string
	// The keyword the child runs; a caller that builds its own child (`backlog-drive-unit.ts`) names none.
	keyword?: WorkflowKeyword
}

// `kickoff` files and plans, as the scheduler does; the runs that implement are the worker's.
const ROLES: Readonly<Record<WorkflowKeyword, AgentRole>> = {
	kickoff: agent_role_profile.SCHEDULER,
	fullrun: agent_role_profile.WORKER,
	halfrun: agent_role_profile.WORKER,
	prrun: agent_role_profile.WORKER,
	retrospective: agent_role_profile.SCHEDULER,
}

// Names the child's origin in its opening prompt, which is how `josh cost:audit` tells a handed-over run
// from a typed one (`cost-audit-kind.ts`); every past wording of the preamble carries it.
const ORIGIN_MARKER = 'through `josh run:handoff`'

// The child is started headless: no person answers it, so a stop that needs one ends its session, and
// what it says last is all the session that handed it over reads back.
const PREAMBLE = [
	`${run_handoff_opening.OPENING} ${ORIGIN_MARKER}; the brief below is the work it hands over.`,
	'Nobody answers this session: a question for the person ends it, written as the final message.',
	'End the final message with the URL of every Issue and pull request this run created.',
].join(' ')

function role_of(keyword: WorkflowKeyword): AgentRole {
	return ROLES[keyword]
}

// Every hand-off child shares the checkout it was started in, so a fixed name directly under the scratch
// directory (`body.md`, `plan.md`) is one file concurrent children overwrite (joshuafolkken/kit#7811).
// Each child is handed its own directory, named for the same start time as its log.
function scratch_directory(keyword: WorkflowKeyword, now: number): string {
	return `${JOSH_TMP_DIRECTORY}/handoff-${keyword}-${String(now)}`
}

function scratch_line(scratch: string): string {
	return `Write every file a \`*-file\` argument reads (body, plan, rationale, brief) under \`${scratch}/\`, never under a fixed name directly in \`${JOSH_TMP_DIRECTORY}/\`: other sessions in this checkout write there.`
}

// The keyword line comes first, so the child reads it as the explicit invocation it is; an investigated
// `kickoff new` brief is followed by the rules it files by (`run-handoff-rules.ts`).
function prompt_of(handoff: WorkflowHandoff, brief: string, scratch: string): string {
	const rules = run_handoff_rules.embedded(handoff, brief)
	const parts = [handoff.line, PREAMBLE, scratch_line(scratch), brief.trim()]

	if (rules !== undefined) parts.push(rules)

	return agent_safe_text.printable(parts.join('\n\n'))
}

function argv_of(
	child: HandoffChild,
	environment: AgentEnvironment = process.env,
): AgentArgvResult {
	const chosen = backlogrun_launch.chosen_environment(child.provider, environment)
	const resolved = agent_role_profile.resolve(child.role, chosen)

	if (resolved.kind === 'rejected') return resolved

	const { keyword, cwd } = child
	const profile = run_handoff_route.profile_of({
		keyword,
		resolved: resolved.profile,
		environment: chosen,
		cwd,
	})

	return agent_argv.with_profile_in(child.prompt, profile, cwd)
}

function log_path(git_directory: string, keyword: WorkflowKeyword, now: number): string {
	const suffix = `-${keyword}-${String(now)}.log`

	return durable_state.path(durable_state.PREFIX.HANDOFF_LOG, git_directory, suffix)
}

// The child's own `josh` commands resolve the provider it was handed, never a Codex session this was
// typed in — the same environment `josh backlogrun` hands its parent. It is marked a hand-off child, so
// a `backlogrun` parent that starts the retrospective unit is never driven or cut by the unit's hooks.
// The handed line goes with it, so the child's `issue:file` withholds `auto-ok` from the Issue a
// handed-off implementing run files and implements itself (`issue-handoff-filing.ts`). A unit started
// with no typed line (`backlog-drive-unit.ts`) clears an inherited one. The investigated mark is cleared
// for every child; only `run_handoff_template.environment_of` sets it again.
function request_of(built: BuiltArgv, cwd: string, log: string, line?: string): LaunchRequest {
	const environment = {
		...run_headless.handoff_child_environment(),
		[run_headless_keys.HANDOFF_LINE_KEY]: line,
		[run_headless_keys.HANDOFF_INVESTIGATED_KEY]: undefined,
		[agent_role_profile.CODEX_SESSION_KEY]: undefined,
		[agent_role_profile.HANDED_PROVIDER_KEY]: built.profile.provider,
	}

	return { argv: built.argv, cwd, env: environment, log_path: log, profile: built.profile }
}

// `kickoff` ends at a filed Issue or a plan, and `retrospective` at its carry mark, so their result is
// waited for; a run that implements takes long enough that the main session is handed the log and
// `run:progress` instead.
function is_waited(keyword: WorkflowKeyword): boolean {
	return keyword === 'kickoff' || keyword === 'retrospective'
}

const run_handoff_launch = {
	ORIGIN_MARKER,
	argv_of,
	is_waited,
	log_path,
	prompt_of,
	request_of,
	role_of,
	scratch_directory,
}

export type { BuiltArgv, HandoffChild }
export { run_handoff_launch }
