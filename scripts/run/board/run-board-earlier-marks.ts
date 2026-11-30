import type { BoardRow } from './run-board-layout-types'

// How an earlier run's lane is drawn, from rows already laid out (`run-board-earlier.ts` reads the
// lanes), so a board drawn where it is watched (joshuafolkken/kit#9182) draws it without the lane
// records.

// The mark an earlier run's lane draws after its title, its phase keeping its place
// (joshuafolkken/kit#4269, #7098), two columns wide as every row icon is (`run-board-labels.ts`, kept
// out of it by its size).
const EARLIER_ICON = '🧳'

// 🧳 over the blanks a tail leads with in place of the finish it draws none of (joshuafolkken/kit#7994),
// so what follows keeps its column; else one blank before what it leads with, or 🧳 alone.
function marked_first(first: string): string {
	if (first === '') return EARLIER_ICON
	if (first.trim() === '') return `${EARLIER_ICON}${first.slice(EARLIER_ICON.length)}`

	return `${EARLIER_ICON} ${first}`
}

// An earlier run's row's tail led by 🧳 (`marked_first`); any other row's tail as it is.
function earlier_marked(row: BoardRow, tail: ReadonlyArray<string>): Array<string> {
	if (row.is_earlier !== true) return [...tail]

	const [first = '', ...rest] = tail

	return [marked_first(first), ...rest]
}

// The marks the legend names beside the row leads: 🧳 where an earlier run's lane is drawn.
function marks_of(rows: ReadonlyArray<BoardRow>): Array<string> {
	return rows.some((row) => row.is_earlier === true) ? [EARLIER_ICON] : []
}

// A child working now — this run's, or an earlier run's lane holding a place.
function is_live(row: BoardRow): boolean {
	return row.state === 'running'
}

const run_board_earlier_marks = { EARLIER_ICON, earlier_marked, is_live, marks_of }

export { run_board_earlier_marks }
