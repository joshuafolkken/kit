import { lane_handed_child, type HandedRun } from './lane-handed-child'
import type { ProcessTable } from './lane-process-table'
import { lane_single_hold } from './lane-single-hold'

// Whether a handed-off run was started in a lane and has not claimed it — the one answer `run:board`
// and `run:progress` share (joshuafolkken/kit#9263). Nothing records the launch: the run is its living
// process beside a lane whose hold is free.
//
// **A free hold is also what a finished run leaves**, with its process still ending and its lane still
// open. Its release of the hold is recorded (`run-hold-released.ts`) and is no older than its process;
// the release of an earlier run in a reused lane is older.

interface StartingLane {
	issue: string
	directory: string
}

function has_released(lane: StartingLane, run: HandedRun): boolean {
	const released_ms = lane_single_hold.released_ms(lane.directory)

	return released_ms !== undefined && released_ms >= run.started_ms
}

/**
 * The run starting in `lane`, or `undefined` when there is none, it has claimed the lane, or it has
 * released it. The release is read only once the lane has a living, unclaimed run.
 */
function run_of(lane: StartingLane, rows: ProcessTable): HandedRun | undefined {
	if (!lane_single_hold.is_unclaimed(lane.directory)) return undefined

	const run = lane_handed_child.run_in(rows, lane.issue)

	return run === undefined || has_released(lane, run) ? undefined : run
}

const lane_starting = { run_of }

export { lane_starting }
