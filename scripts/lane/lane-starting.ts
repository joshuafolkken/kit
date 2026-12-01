import { git_directory } from '#scripts/discovery/git-directory'
import { run_event_kind } from '#scripts/run/event/run-event-kind'
import { run_event_scope } from '#scripts/run/event/run-event-scope'
import { run_event_stream, type RunEvent } from '#scripts/run/event/run-event-stream'
import { run_event_tail } from '#scripts/run/event/run-event-tail'
import { lane_handed_child, type HandedRun } from './lane-handed-child'
import type { ProcessTable } from './lane-process-table'
import { lane_single_hold } from './lane-single-hold'

// Whether a handed-off run was started in a lane and has not claimed it — the one answer `run:board`
// and `run:progress` share (joshuafolkken/kit#9263). Nothing records the launch: the run is its living
// process beside a lane whose hold is free.
//
// **A free hold is also what a finished run leaves**, with its process still ending and its lane still
// open. Such a run wrote one of `CLAIMED_KINDS` for its issue after its process started, which a run
// that has not claimed cannot have. An event of an earlier run in a reused lane is older than the process.

const { EVENT_KIND } = run_event_kind
const CLAIMED_KINDS: ReadonlySet<string> = new Set([
	EVENT_KIND.LANE_PHASE,
	EVENT_KIND.CUT,
	EVENT_KIND.SHIP_LAUNCH,
	EVENT_KIND.PARK,
	EVENT_KIND.MERGE,
])

interface StartingLane {
	issue: string
	directory: string
}

function events_of(directory: string): ReadonlyArray<RunEvent> {
	const shared = git_directory.resolve_git_directory(directory)

	return shared === undefined ? [] : run_event_tail.read_events(run_event_stream.target_of(shared))
}

function has_claimed(lane: StartingLane, run: HandedRun): boolean {
	return events_of(lane.directory).some(
		(event) =>
			CLAIMED_KINDS.has(event.kind) &&
			run_event_scope.issue_named(event) === lane.issue &&
			Date.parse(event.at) >= run.started_ms,
	)
}

/**
 * The run starting in `lane`, or `undefined` when there is none or it has claimed the lane. The event
 * stream is read only once the lane has a living, unclaimed run.
 */
function run_of(lane: StartingLane, rows: ProcessTable): HandedRun | undefined {
	if (!lane_single_hold.is_unclaimed(lane.directory)) return undefined

	const run = lane_handed_child.run_in(rows, lane.issue)

	return run === undefined || has_claimed(lane, run) ? undefined : run
}

const lane_starting = { run_of }

export { lane_starting }
