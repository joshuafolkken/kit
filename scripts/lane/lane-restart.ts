import { git_stash } from '#scripts/git/stash/git-stash'
import { issue_cite } from '#scripts/issue/issue-cite'
import { IN_PROGRESS_LABEL } from '#scripts/issue/issue-labels'
import { issue_number_shape } from '#scripts/issue/issue-number-shape'
import { session_cite } from '#scripts/issue/session-cite'
import { run_cut } from '#scripts/run/cut/run-cut'
import { run_event_stream } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { lane_child_record } from './lane-child-record'
import { lane_dispatch, type DispatchOutcome } from './lane-dispatch'
import { lane_preserve, type KeptWork } from './lane-preserve'
import { lane_reap } from './lane-reap'
import { lane_registry, type LaneInfo } from './lane-registry'
import { lane_residents } from './lane-residents'
import { lane_state } from './lane-state'
import { lane_state_record, type PauseOrigin } from './lane-state-record'

// `josh lane:restart <N>` — a person stops a running lane child and starts its issue over in a fresh
// session, typically after correcting the Issue's specification mid-run.
//
// **The restart is a hand-off inside the parent's re-confirm window, not a recovery.** Killing the child
// alone would let `lane:await` book it stopped and `run:merge` classify it — an `outage` resumes the old
// session with the old specification in mind, anything else is parked `run:stalled` and counted as a
// failure. `run:cut` already hands a lane to a new process inside `lane:await`'s re-confirm window, so a
// child that disappears and reappears under the same `fullrun #<N>` pattern is never collected: the
// restart stops, stashes and re-dispatches within that window, and no failure or outage is counted.
//
// **No GitHub round-trip sits between the stop and the launch**, since one slow answer would outlast the
// window. The `in-progress` marker is claimed while the old child still runs — a refused claim stops
// nothing — and the Issue comment naming the stash is posted after the fresh child is up.
//
// The fresh dispatch reads no exit record (an outage record would otherwise resume the stopped session),
// a carried cut is ended (its successor would adopt the old hand-off), and the work in the tree is
// stashed with the recovery line on the Issue. The `restart` event follows the dispatch's own
// `child-launch`, so the stream and `run:board` say a person restarted the child.

const RESTART_OCCASION = 'lane restart'
const RESTART_CAUSE = 'a person restarted its child with `lane:restart`'
const DISPATCHED_KIND = 'dispatched'
const NO_LANE_KIND = 'no-lane'
const NOT_RUNNING_KIND = 'not-running'
const UNCLAIMED_KIND = 'unclaimed'
const CONFLICTED_KIND = 'conflicted'
const PAUSED_KIND = 'paused'
const OTHER_RUN_KIND = 'other-run'
// What the fresh dispatch runs.
const DISPATCHED_KEYWORD = 'fullrun'

type Unsaved = Extract<KeptWork, { kind: 'unsaved' }>

interface Restarted {
	kind: 'restarted'
	dispatch: DispatchOutcome
	stash: string | undefined
}

type Refused =
	| { kind: typeof NO_LANE_KIND }
	| { kind: typeof NOT_RUNNING_KIND }
	| { kind: typeof UNCLAIMED_KIND; reason: string }
	| { kind: typeof CONFLICTED_KIND; directory: string }
	| { kind: typeof PAUSED_KIND; paused_by: PauseOrigin }
	| { kind: typeof OTHER_RUN_KIND; keyword: string }
type RestartOutcome = Restarted | Unsaved | Refused

// A cut the stopped child carried would hand its successor the old session's hand-off at
// `run:cut --resume`; the fresh session has to start from the Issue instead.
function end_carried_cut(lane: LaneInfo): void {
	const carried = run_cut.lane_cut_sync(lane.directory)

	if (carried !== undefined) run_cut.end_cut(carried.target)
}

async function record_restart(issue: string): Promise<void> {
	await run_event_stream_emit.emit(
		run_event_stream.EVENT_KIND.RESTART,
		`${issue_cite.plain_for('program', issue)} restarted in a fresh session by a person`,
	)
}

// A tree that could not be read or pushed is left as it is: re-dispatching into it would hand the fresh
// session the stopped one's half-done work as though it were its own.
async function relaunch(lane: LaneInfo): Promise<RestartOutcome> {
	end_carried_cut(lane)
	const saved = await lane_preserve.keep_work(lane.issue, lane.directory, RESTART_OCCASION)

	if (saved.kind === 'unsaved') return saved
	const dispatch = await lane_dispatch.dispatch_child(lane.issue, 'restart')

	if (dispatch.kind === DISPATCHED_KIND) await record_restart(lane.issue)

	if (saved.stash !== undefined) {
		await lane_preserve.announce(lane.issue, saved.stash, RESTART_CAUSE)
	}

	return { kind: 'restarted', dispatch, stash: saved.stash }
}

// A child that ended on its own during the claim (say, right after merging its PR) is a finished child
// for `run:merge` to collect — relaunching it would re-run a done issue inside the re-confirm window.
// What the stopped child started outside its tree goes with it, so the fresh session starts beside none
// of it (`lane-residents.ts`).
async function stop_and_relaunch(lane: LaneInfo): Promise<RestartOutcome> {
	const reaped = lane_reap.reap_child(lane)

	if (reaped.length === 0) return { kind: NOT_RUNNING_KIND }
	lane_residents.report(lane_residents.end_residents(lane, reaped), session_cite.issue(lane.issue))

	return await relaunch(lane)
}

// A paused lane's child is stopped, not ended: the table has no launch from `paused`, so a fresh child
// would run unpaused while the record still says paused (joshuafolkken/kit#8775). A handed-off `halfrun`
// or `prrun` is left too: the fresh `fullrun` would merge what its person asked to review
// (joshuafolkken/kit#9269).
async function idle_refusal(issue: string): Promise<Refused | undefined> {
	if (!lane_reap.is_child_running(issue)) return { kind: NOT_RUNNING_KIND }
	const children = lane_child_record.live_children(issue)
	const other = children.find(({ keyword }) => keyword !== DISPATCHED_KEYWORD)

	if (other !== undefined) return { kind: OTHER_RUN_KIND, keyword: other.keyword }
	const paused_by = lane_state_record.pause_origin(await lane_state.read_state(issue))

	return paused_by === undefined ? undefined : { kind: PAUSED_KIND, paused_by }
}

// A tree with unresolved conflicts (a sync's merge stopped mid-way) cannot be stashed, so it is refused
// before the stop — stopping first would strand the lane with no child and nothing re-dispatched.
/** Stop the running child of `#<N>`'s lane and re-dispatch the issue there in a fresh session. */
async function restart(issue: string): Promise<RestartOutcome> {
	issue_number_shape.require_issue_number(issue)
	const lane = await lane_registry.find_open_lane(issue)

	if (lane === undefined) return { kind: NO_LANE_KIND }
	const idle = await idle_refusal(issue)

	if (idle !== undefined) return idle

	if (await git_stash.has_conflict(lane.directory)) {
		return { kind: CONFLICTED_KIND, directory: lane.directory }
	}

	const claim = await lane_dispatch.claim_marker(issue)

	if (!claim.is_applied) return { kind: UNCLAIMED_KIND, reason: claim.reason }

	return await stop_and_relaunch(lane)
}

function stash_sentence(stash: string | undefined): string {
	if (stash === undefined) return 'The lane held no uncommitted work.'

	return `Its uncommitted work was stashed — recover with \`pnpm josh stash:pop "${stash}"\`.`
}

// A dispatch that failed leaves the stopped child to `run:merge`: nothing re-appeared inside the
// re-confirm window, so the parent collects it as it would any stopped child.
function restarted_text(outcome: Restarted, issue: string): string {
	const head = `Stopped the child for ${session_cite.issue(issue)}. ${stash_sentence(outcome.stash)}`
	const dispatch = lane_dispatch.describe(outcome.dispatch, issue)

	if (outcome.dispatch.kind === DISPATCHED_KIND) return `${head} ${dispatch}`

	return `${head} The fresh dispatch failed, so \`run:merge\` will collect the stopped child: ${dispatch}`
}

function unsaved_text(outcome: Unsaved, issue: string): string {
	return `The child for ${session_cite.issue(issue)} was stopped, but its uncommitted work could not be stashed (${outcome.reason}), so nothing was re-dispatched and the lane is left at ${outcome.directory}; \`run:merge\` will collect the stopped child.`
}

function held_text(
	outcome: Exclude<Refused, { kind: typeof NO_LANE_KIND | typeof PAUSED_KIND }>,
	issue: string,
	cited: string,
): string {
	if (outcome.kind === OTHER_RUN_KIND) {
		return `The child for ${cited} is a handed-off \`${outcome.keyword}\`, and a restart would run it as \`${DISPATCHED_KEYWORD}\`, which merges, so it was left as it is — nothing was stopped or re-dispatched.`
	}

	if (outcome.kind === CONFLICTED_KIND) {
		return `The lane for ${cited} has unresolved conflicts, which \`git stash\` cannot keep, so the running child was left as it is — nothing was stopped or re-dispatched. Resolve them, or run \`git -C ${outcome.directory} merge --abort\`, then run \`pnpm josh lane:restart ${issue}\` again.`
	}

	if (outcome.kind === UNCLAIMED_KIND) {
		return `The \`${IN_PROGRESS_LABEL}\` label could not be confirmed on ${cited} (${outcome.reason}), so the running child was left as it is — nothing was stopped or re-dispatched.`
	}

	return `No child is running in the lane for ${cited}, so nothing was stopped or re-dispatched — a child that has already ended is \`run:merge\`'s to collect.`
}

function refused_text(outcome: Refused, issue: string): string {
	const cited = session_cite.issue(issue)

	if (outcome.kind === NO_LANE_KIND) {
		return `No lane is open for ${cited}, so there is no child to restart.`
	}

	if (outcome.kind === PAUSED_KIND) {
		return `The lane for ${cited} is paused by ${outcome.paused_by}, so its child was left as it is — nothing was stopped or re-dispatched. Resume the lane first, then run \`pnpm josh lane:restart ${issue}\` again.`
	}

	return held_text(outcome, issue, cited)
}

function describe(outcome: RestartOutcome, issue: string): string {
	if (outcome.kind === 'unsaved') return unsaved_text(outcome, issue)

	return outcome.kind === 'restarted'
		? restarted_text(outcome, issue)
		: refused_text(outcome, issue)
}

const lane_restart = { describe, restart }

export type { RestartOutcome }
export { lane_restart }
