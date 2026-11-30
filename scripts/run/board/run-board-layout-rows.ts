import { run_board_human } from './run-board-human'
import { run_board_layout_order } from './run-board-layout-order'
import type { BoardLayout, BoardRow } from './run-board-layout-types'

// The rows of a laid-out plan as the frame reads them (`run-board-layout.ts` lays them out). It reads
// a layout only, so a board drawn where it is watched (joshuafolkken/kit#9182) draws a layout assembled
// on the server without the code that assembles it.

const EMPTY_LAYOUT: BoardLayout = { active: [], queued: [], people: [], unreached: [] }

// The queued rows, an epic's children among them.
function queued_rows(layout: BoardLayout): Array<BoardRow> {
	return layout.queued.flatMap((entry) => (entry.kind === 'row' ? [entry.row] : entry.rows))
}

// Every row the layout draws, an epic's children among them — what the header counts and the legend reads.
function rows_of(layout: BoardLayout): Array<BoardRow> {
	return [...layout.active, ...queued_rows(layout), ...layout.people, ...layout.unreached]
}

// The single runs' rows beside the run, in the order `🏠 runs` draws them.
function single_rows(layout: Pick<BoardLayout, 'singles'>): Array<BoardRow> {
	return (layout.singles ?? []).map((single) => single.row)
}

// Every row the frame draws — the single runs', the counted ones and the earlier run's lanes — what
// the legend reads.
function drawn_rows(layout: BoardLayout): Array<BoardRow> {
	return [single_rows(layout), rows_of(layout), layout.blockers ?? [], layout.earlier ?? []].flat()
}

// Every row waiting on a person: the touched children parked on a decision, the untouched children a
// stop names, then the blockers outside the run a person acts on — what the 🙋 section draws and the
// header and the now line count as a person's.
function people_of(layout: BoardLayout): Array<BoardRow> {
	const asked = layout.active.filter((row) => row.state === 'human')

	return [...asked, ...layout.people, ...(layout.blockers ?? [])]
}

// The single runs' rows, the run's own rows `apart` does not name, then the earlier run's lanes still
// holding a place.
function lane_rows(layout: BoardLayout, apart: ReadonlyArray<BoardRow>): Array<BoardRow> {
	const own = layout.active.filter((row) => !apart.includes(row))

	return [single_rows(layout), own, layout.earlier ?? []].flat()
}

// The lanes section's rows: those neither finished nor waiting on a person's decision.
function lanes_drawn(layout: BoardLayout): Array<BoardRow> {
	const finished = layout.active.filter((row) => run_board_layout_order.is_finished(row.state))

	return lane_rows(layout, [...finished, ...people_of(layout)])
}

// The parked children the findings section says the park of: still parked on the board, their rows
// drawing no park reason of their own. A child a person released or closed is no row of this
// (joshuafolkken/kit#4127), and a reason its row draws is not said twice.
function listed_parks(layout: BoardLayout): ReadonlySet<number> {
	const parks = layout.active.filter((row) => row.state === 'parked' && row.reason === undefined)

	return new Set(parks.map((row) => row.number))
}

const run_board_layout_rows = {
	EMPTY_LAYOUT,
	active_order: run_board_layout_order.active_order,
	drawn_rows,
	is_decision: run_board_human.is_decision,
	is_finished: run_board_layout_order.is_finished,
	is_settled: run_board_layout_order.is_settled,
	lane_rows,
	lanes_drawn,
	listed_parks,
	people_of,
	queued_rows,
	rows_of,
	single_rows,
}

export { run_board_layout_rows }
