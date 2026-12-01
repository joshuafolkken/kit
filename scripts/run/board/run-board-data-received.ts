import type { Fetch } from './run-board-fetch'
import type { GatherRead } from './run-board-gather'
import {
	run_board_state,
	type BoardData,
	type BoardState,
	type BoardView,
	type DataPost,
	type FetchKey,
} from './run-board-state'

// The receiving half of `run-board-data.ts`: the data a live board's worker posted, laid over the reads
// it was posted beside, and what the frame keeps of the last redraw. It reads nothing, so a board drawn
// where it is watched (joshuafolkken/kit#9182) takes it without the gathering half.

const { FRESH_VIEW } = run_board_state
const NO_ANSWER: ReturnType<Fetch<never>['answer']> = undefined
// A read the worker still waits on, held on the board's side only so the frame says so; it never
// lands there, since the board's side folds nothing in.
const IN_FLIGHT: Fetch<never> = { landed: Promise.resolve(), answer: () => NO_ANSWER }

function held(in_flight: ReadonlyArray<FetchKey>, key: FetchKey): Fetch<never> | undefined {
	return in_flight.includes(key) ? IN_FLIGHT : undefined
}

// The posted data over the reads it was posted beside.
function received(post: DataPost, read: GatherRead): BoardData {
	const { in_flight, ...kept } = post

	return {
		...kept,
		...read,
		plan_fetch: held(in_flight, 'plan_fetch'),
		closed_fetch: held(in_flight, 'closed_fetch'),
		thanks_fetch: held(in_flight, 'thanks_fetch'),
		rate_limit_fetch: held(in_flight, 'rate_limit_fetch'),
		issue_count_fetch: held(in_flight, 'issue_count_fetch'),
		pinned_fetch: held(in_flight, 'pinned_fetch'),
	}
}

// Read off the data alone, since a board drawn where it is watched holds no read of the run.
function is_same_run(state: BoardState, data: BoardData): boolean {
	const { run_started_ms } = state

	if (run_started_ms === data.run_started_ms) return true

	return run_started_ms !== undefined && run_started_ms === data.starting_ms
}

// What the frame keeps from the last redraw: all of it on the same run, its lane claimed since or not,
// none on a different one, so no spinner, typing, sound or baseline of the previous run carries over.
function view_for(state: BoardState, data: BoardData): BoardView {
	return is_same_run(state, data) ? state : FRESH_VIEW
}

const run_board_data_received = { received, view_for }

export { run_board_data_received }
