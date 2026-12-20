import path from 'node:path'
import { agent_provider, type AgentEnvironment } from '#scripts/agent/agent-provider'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { context_cut_payback } from '#scripts/cost-runtime/context-cut-payback'
import { cost_cli, type CostVerdict } from '#scripts/cost-runtime/cost-cli'
import { cost_verdict } from '#scripts/cost-runtime/cost-verdict'
import type { HookContext } from '#scripts/hooks/hook-context'
import { agent_session_environment } from '#scripts/josh/agent-session-environment'
import type { GuardRun } from '#scripts/josh/hook-decision'
import { lane_child_marker, type MarkerSource } from '#scripts/lane/lane-child-marker'
import { lane_paths } from '#scripts/lane/lane-paths'
import { json_value } from '#scripts/lib/json-value'
import { run_scratch_path } from '#scripts/lib/run-scratch-path'
import { run_cut, type RunCut } from '#scripts/run/cut/run-cut'
import { run_cut_decline } from '#scripts/run/cut/run-cut-decline'
import { run_cut_handoff } from '#scripts/run/cut/run-cut-handoff'
import { run_cut_ready } from '#scripts/run/cut/run-cut-ready'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { edit_tool } from './edit-tool'
import { implementation_cut_verdict } from './implementation-cut-verdict'
import { shell_segments } from './shell-segments'

// The implementation-phase cut, delivered at the call it binds on.
//
// **The verdict is read at the working-tree boundary, not at the entry.** A lane child ends its
// process *during* implementation once its recent-context cost crosses its own threshold, and a
// fresh one resumes back into implementation. Read only at session entry, where the context has not
// yet grown, the verdict answers `under` by construction; so the guard reads it at each edit, the
// same way `pre-gate-cut.ts` binds the boundary one step later. `cost_cli.session_verdict` is
// synchronous and is the statistic `pnpm josh cost --cut` prints, priced over the implementation cut's
// own horizon rather than its shared one (joshuafolkken/kit#8817), so the guard reads it directly rather than approximating it —
// the same statistic, never a second measurement.

// The two edit tools the `PreToolUse` matcher routes here (`edit-tool.ts`), and the working-tree
// boundary the cut is taken at. A `PreToolUse` refusal fires *before* the edit lands, so the tree is at
// the consistent state the previous edit left it — the "between edit batches, never mid-edit" boundary
// `pre-gate-cut.md` requires, reached without waiting for a check to go green.
const { is_edit_tool } = edit_tool

// The one spelling that takes this cut rather than the pre-gate one: `--impl`. A bare `pnpm josh
// run:cut <N>` is the pre-gate boundary and `--resume` / `--end` / `--json` ask about a cut rather than
// take one, so `cost-run-cut.ts` looks for the flag that makes it the implementation-phase cut.
const CUT_COMMANDS: ReadonlySet<string> = new Set(['run:cut'])
const IMPL_FLAG = /(?:^|\s)--impl(?:[=\s]|$)/u
const RESUME_FLAG = /(?:^|\s)--resume(?:[=\s]|$)/u

// Segment-wise so a spelling quoted inside a body is not read as the call.
function calls_cut_with(command: string, flag: RegExp): boolean {
	return shell_segments
		.segments_of(command)
		.some((segment) => shell_segments.is_josh_command(segment, CUT_COMMANDS) && flag.test(segment))
}

// Whether this command takes the implementation-phase cut.
function takes_the_impl_cut(command: string): boolean {
	return calls_cut_with(command, IMPL_FLAG)
}

// Whether this command asks for a cut's resume verdict — the call a relaunched lane child opens with.
function resumes_a_cut(command: string): boolean {
	return calls_cut_with(command, RESUME_FLAG)
}

// What the trigger has to know about the world, passed in so the decision is testable without a lane on
// disk, a cut record, or a session transcript. `verdict` is the synchronous `pnpm josh cost --cut`
// reading — the same per-request billed-input statistic, priced over the implementation cut's horizon.
interface LaneCostState {
	directory: string
	source: MarkerSource
	carried: (now?: Date) => RunCut | undefined
	// The issue whose run hold stands over this checkout — how a `fullrun`
	// held outside a lane is told apart from a person's tree.
	held_issue: () => string | undefined
	verdict: () => CostVerdict
	// Whether `run:cut --impl` could take the cut for this issue now — see `can_cut_sync`.
	can_cut: (issue: string) => boolean
}

// **The guard asks for a cut only where `run:cut --impl` could take one** (joshuafolkken/kit#3881).
// A run held on the default branch, or one whose cut was already answered `not-a-lane` / `unready`
// under this hold, can only be refused again, so each refusal was a round trip that cut nothing. The
// decline record is a file read and comes first; the tree read spawns git and comes second. Both are
// read under the call's cwd.
function can_cut_sync(issue: string, cwd: string): boolean {
	const directory = run_cut.worktree_git_directory_sync(cwd)

	if (run_cut_decline.is_declined_sync(issue, directory)) return false

	return run_cut_ready.is_ready_sync(() => run_cut_ready.read_tree_sync(cwd))
}

function is_named(value: string | undefined): boolean {
	return value !== undefined && value !== ''
}

// A relaunched Claude hook names its transcript even when no session id is exported. An exported id
// (a unit prices its parent's session) and an OpenAI thread id already identify the session;
// conflicting providers remain unmeasurable.
function environment_for(transcript: string, source: AgentEnvironment): AgentEnvironment {
	if (
		agent_provider.resolve_provider(source).kind === 'rejected' ||
		is_named(source[agent_provider.CODEX_SESSION_KEY]) ||
		is_named(source[agent_session_environment.SESSION_ID_KEY])
	) {
		return source
	}

	return {
		...source,
		[agent_session_environment.SESSION_ID_KEY]: path.basename(transcript, '.jsonl'),
	}
}

// The verdict of the hook's own transcript, cached per transcript so a resumed session never reads
// the verdict its predecessor left.
function session_verdict(
	transcript: string,
	directory: string,
	source: AgentEnvironment,
): CostVerdict {
	return implementation_cut_verdict.reused_verdict(
		() =>
			cost_cli.session_verdict({
				cwd: directory,
				environment: environment_for(transcript, source),
				remaining: context_cut_payback.IMPLEMENTATION_REMAINING_REQUESTS,
			}),
		transcript,
	)
}

function current_state(context: HookContext, transcript?: string): LaneCostState {
	const { cwd, env } = context

	return {
		directory: cwd,
		source: env,
		// The cut record and the run hold of the call's own work tree.
		carried: (now?: Date): RunCut | undefined =>
			run_cut.carried_cut_sync(now, run_cut.worktree_git_directory_sync(cwd)),
		held_issue: (): string | undefined =>
			run_cut.held_issue_sync(run_cut.worktree_git_directory_sync(cwd)),
		// **Read through the short reuse window**. The row now fires per
		// threshold crossing rather than once per run, so this predicate is a candidate on every edit;
		// the window collapses one turn's burst of edits to a single whole-transcript price.
		verdict: (): CostVerdict =>
			transcript === undefined
				? implementation_cut_verdict.reused_verdict(
						() =>
							cost_cli.session_verdict({
								cwd,
								environment: env,
								remaining: context_cut_payback.IMPLEMENTATION_REMAINING_REQUESTS,
							}),
						cwd,
					)
				: session_verdict(transcript, cwd, env),
		can_cut: (issue: string): boolean => can_cut_sync(issue, cwd),
	}
}

// A dispatched lane child's issue for this checkout. The dispatch mark is what tells a child apart from
// a person, read from the environment against this lane's own issue so a
// leaked mark for another issue reads as a person.
function lane_child_issue(state: LaneCostState): string | undefined {
	if (!lane_child_marker.is_child_of(state.directory, state.source)) return undefined

	return lane_paths.lane_issue_of(state.directory, { ...state.source })
}

// The issue a run holds this checkout for, read only outside a lane: a lane's hold is its dispatched
// child's, so a person finishing that lane's work carries no mark and still sees no refusal.
function held_run_issue(state: LaneCostState): string | undefined {
	if (lane_paths.lane_issue_of(state.directory, { ...state.source }) !== undefined) return undefined

	return state.held_issue()
}

// **A ship reviewer is not the run, though it carries its mark and its hold**
// (joshuafolkken/kit#3623). The supervisor launches it in the implementing child's own checkout and
// waits on it, so a cut would end the one session whose findings file the supervisor reads and relaunch
// a second child beside the supervisor's repair. `agent_session_role` is what tells the two apart.
function implementing_run_issue(state: LaneCostState): string | undefined {
	if (agent_session_role.is_reviewer(state.source)) return undefined

	return lane_child_issue(state) ?? held_run_issue(state)
}

// The run this checkout's edits belong to, with no cut already carried — a dispatched lane child, or
// **a `fullrun` held in its own checkout**: the cut was lane-only, so a run a
// person started grew without a bound mid-implementation. The run hold naming an issue is what marks
// such a run, and a person's tree holds nothing, so it still sees no refusal. **The carried-cut half
// keeps the guard silent between a cut and its resume**, exactly as `pre-gate-cut.ts`'s does: a record
// naming this issue means a cut is already in flight, and `begin_cut`'s exclusive create would refuse
// a second one anyway.
function uncut_run_issue(state: LaneCostState): string | undefined {
	const issue = implementing_run_issue(state)

	if (issue === undefined) return undefined

	return state.carried()?.issue === issue ? undefined : issue
}

function file_path_of(call: GuardedCall): string {
	if (!json_value.is_record(call.input)) return ''

	const value = call.input['file_path']

	return typeof value === 'string' ? value : ''
}

// **The run's scratch is never refused**: the handoff the refusal asks for (joshuafolkken/kit#4975 —
// a run that ran a check between the refusal and the handoff `Write` could not write it, and
// `run:cut --impl` relaunched on the previous cut's stale handoff), the `.josh/tmp/` probes and the
// ship body draft (joshuafolkken/kit#9534). One definition, shared with the investigation count.
function is_run_scratch_write(call: GuardedCall, directory: string): boolean {
	return run_scratch_path.is_run_scratch(file_path_of(call), directory)
}

// The uncut run an edit would be refused for — none where the edit writes the run's own scratch.
function refusable_issue(call: GuardedCall, state: LaneCostState): string | undefined {
	const issue = uncut_run_issue(state)

	if (issue === undefined) return undefined

	return is_run_scratch_write(call, state.directory) ? undefined : issue
}

// Only a measured `over` warrants a cut, inside or outside a lane (joshuafolkken/kit#6575).
// An unmeasurable verdict is undetermined: relaunching cannot supply a provider's missing transcript.
function warrants_the_cut(state: LaneCostState): boolean {
	return state.verdict() === cost_verdict.OVER_VERDICT
}

// **The tool-name test comes first and the world is consulted second, the cost measurement last.** This
// predicate is asked of every call in the run, so the `Edit` / `Write` string match keeps the lane read
// off all but the edits, and the lane read keeps the transcript-priced verdict off every edit but those
// a dispatched child makes in an uncut lane — where crossing the threshold is exactly the event this
// guard exists to catch.
//
// Whether the cut could be taken is asked only once a measured `over` warrants it, so an
// under-threshold or unmeasurable edit spawns no git.
function is_over_threshold_edit(call: GuardedCall, state: LaneCostState): boolean {
	if (!is_edit_tool(call.name)) return false

	const issue = refusable_issue(call, state)

	if (issue === undefined) return false

	return warrants_the_cut(state) && state.can_cut(issue)
}

// **The threshold in the refusal text is named as the row's own break-even, never spelled**. It is
// priced at the session's own model over `IMPLEMENTATION_REMAINING_REQUESTS` (`context-cut-payback.ts`),
// so it sits below the shared figure `pnpm josh cost --cut` prints, and a spelled literal would go
// stale; the pointed-to `pre-gate-cut.md` names the horizon (#8817).
const THRESHOLD_TEXT = "its horizon's break-even"

// The instruction in the shape a refusal can carry: the handoff in the format the parser reads, the
// cut, and the one verdict that ends the turn — `cut` is the only one, so a run told merely to "take
// the cut" is not left to look it up.
const IMPLEMENTATION_CUT_REASON =
	`⛔ implementation-phase cut: refused on every edit over ${THRESHOLD_TEXT}. ` +
	`Write \`${run_cut_handoff.HANDOFF_PATH}\`: ${run_cut_handoff.HANDOFF_FORMAT}, run ` +
	'`pnpm josh run:cut --impl <N> --handoff <path>`; `cut`: end the turn immediately, no Telegram ' +
	'is owed; else reissue the edit (`.claude/skills/workflow-commands/pre-gate-cut.md`).'

// **A refusal younger than this window is this edit's own refusal being answered**.
// A `decide` row that refused every over-threshold edit would wedge a run whose cut came back `busy` /
// `failed` / `unready` — the very cases once-per-run relied on the reissue passing through. So an edit
// reissued inside this window passes: it is longer than a refusal-then-reissue round trip, so the
// reissue always lands inside it, while a genuinely new crossing past the window refuses again.
const REISSUE_WINDOW_MS = 90_000

function is_reissued_refusal(now_ms: number, delivered_at_ms: number): boolean {
	return now_ms - delivered_at_ms < REISSUE_WINDOW_MS
}

// **Fires on every threshold crossing rather than once per run**. Once per run
// silenced the row for the rest of a process the moment its first refusal landed — and a `busy` /
// `failed` / `unready` verdict, or an edit reissued unchanged, left the context to grow unwatched far
// past the threshold with the cut never taken. `decide` re-asks on every over-threshold edit; the reissue
// window keeps that from wedging a run whose cut came back `busy` / `failed`, and a run that cannot
// cut at all never reaches here — `can_cut_sync` keeps the trigger silent for it. `delivered_at_ms` is this
// row's own last refusal, written by `fire_once` only when a refusal actually fired, so a passed
// reissue does not move it.
function decide(
	_call: GuardedCall,
	run: GuardRun,
	_can_record: boolean,
	delivered_at_ms: number,
): boolean {
	return !is_reissued_refusal(run.now_ms, delivered_at_ms)
}

// Delivery has the calling transcript; candidate selection has only the tool call.
function decide_for_session(
	call: GuardedCall,
	run: GuardRun,
	can_record: boolean,
	delivered_at_ms: number,
): boolean {
	return (
		decide(call, run, can_record, delivered_at_ms) &&
		is_over_threshold_edit(call, current_state(run.context, run.transcript))
	)
}

// The candidate half, priced on nothing: an edit an uncut run could be refused for. Outside a run no
// edit is a candidate, so the row claims nothing another rule delivers.
function is_refusable_edit(call: GuardedCall, state: LaneCostState): boolean {
	return is_edit_tool(call.name) && refusable_issue(call, state) !== undefined
}

function is_refusable_edit_in(call: GuardedCall, context: HookContext): boolean {
	return is_refusable_edit(call, current_state(context))
}

// The row itself, so `delivered-rules.ts` spreads one entry. `decide` fires it per threshold crossing
// in a run that can cut. It declares no `keeps`: the trigger is a budget threshold the child cannot
// observe, so no run takes `run:cut --impl` before crossing it unaided, and the row is reported
// unmeasured rather than scored 0% on an act it cannot make (`rule-value.ts` → "A rule with no
// `keeps` predicate is reported as unmeasured").
const ROW = {
	id: 'implementation-cut',
	is_trigger: is_refusable_edit_in,
	reason: IMPLEMENTATION_CUT_REASON,
	decide: decide_for_session,
	// The opening the reason carried before it was cut to the action and the next command.
	former_reasons: [
		'⛔ implementation-phase cut: this checkout is a lane dispatched',
		"⛔ implementation-phase cut: this run's context crossed the",
	],
	about: {
		title: 'The implementation-phase cut',
		brief:
			'a lane `Edit` past its cut horizon → write a handoff JSON, `pnpm josh run:cut --impl <N> --handoff <path>`',
		topic:
			'`.claude/skills/workflow-commands/pre-gate-cut.md` → "It is a guard, fired at the edit that crosses the threshold"',
		fires:
			'an `Edit` / `Write` by an uncut lane child whose recent context is over the break-even at its own horizon (`IMPLEMENTATION_REMAINING_REQUESTS`, below `pnpm josh cost --cut`); it hands over `pnpm josh run:cut --impl <N> --handoff <path>`. At each threshold crossing',
		quiet:
			"not a lane child, a non-editing tool, the run's own handoff file, already cut, or under the threshold",
	},
}

const implementation_cut = {
	IMPLEMENTATION_CUT_REASON,
	REISSUE_WINDOW_MS,
	ROW,
	decide,
	is_over_threshold_edit,
	is_reissued_refusal,
	resumes_a_cut,
	session_verdict,
	takes_the_impl_cut,
	uncut_run_issue,
}

export type { LaneCostState }
export { implementation_cut }
