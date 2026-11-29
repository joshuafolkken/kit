import { lane_state } from '#scripts/lane/lane-state'
import { run_board_earlier_marks } from './run-board-earlier-marks'
import { run_board_kind, type RowMarks } from './run-board-kind'
import type { BoardRow, RowRead } from './run-board-layout'
import type { ItemStatus } from './run-board-status'

// The lanes on `run:board` that are not this run's (joshuafolkken/kit#4200, #4260, #4269): an earlier
// run's lane that still holds a place under the limit, drawn after the run's own lanes with what its
// record and the stream say it is doing — its phase, its time, its usage and its newest activity, as a
// row of this run's is — and a lane with no lane state record, drawn unknown. Neither is ever counted
// as this run's.

// The earlier run's lanes still holding a place, what each is doing, and the open lanes with no record.
interface EarlierLanes {
	lanes: ReadonlyArray<string>
	statuses?: ReadonlyMap<number, ItemStatus> | undefined
	unknown?: ReadonlyArray<string> | undefined
}

const NO_EARLIER: EarlierLanes = { lanes: [] }

// What an unknown lane's row says after its title: it has no record, and keeps its place.
const UNKNOWN_TAIL = lane_state.NO_STATE_HINT

const { EARLIER_ICON, earlier_marked, is_live, marks_of } = run_board_earlier_marks

function base_row(
	number: number,
	read: RowRead,
): Pick<BoardRow, 'number' | 'title' | keyof RowMarks> {
	return {
		number,
		title: read.titles.get(number),
		...run_board_kind.marks_of(read.labels.get(number)),
	}
}

// The row is drawn as its status says, marked as an earlier run's (`is_earlier`).
function earlier_row(number: number, status: ItemStatus | undefined, read: RowRead): BoardRow {
	return {
		...base_row(number, read),
		state: status?.state ?? 'running',
		status,
		waits: [],
		is_earlier: true,
	}
}

function unknown_row(number: number, read: RowRead): BoardRow {
	return {
		...base_row(number, read),
		state: 'unknown',
		status: undefined,
		waits: [],
		reason: { tail: UNKNOWN_TAIL },
	}
}

function apart_of(
	lanes: ReadonlyArray<string>,
	statuses: ReadonlyMap<number, ItemStatus>,
): Array<number> {
	return lanes.map(Number).filter((number) => !statuses.has(number))
}

// An earlier run's lane holding a place, then a lane with no record, unless this run has touched its
// issue since.
function rows_of(
	earlier: EarlierLanes,
	statuses: ReadonlyMap<number, ItemStatus>,
	read: RowRead,
): Array<BoardRow> {
	const lanes = apart_of(earlier.lanes, statuses)
	const unknown = apart_of(earlier.unknown ?? [], statuses)

	return [
		...lanes.map((number) => earlier_row(number, earlier.statuses?.get(number), read)),
		...unknown.map((number) => unknown_row(number, read)),
	]
}

const run_board_earlier = {
	EARLIER_ICON,
	NO_EARLIER,
	UNKNOWN_TAIL,
	earlier_marked,
	is_live,
	marks_of,
	rows_of,
}

export { run_board_earlier }
export type { EarlierLanes }
