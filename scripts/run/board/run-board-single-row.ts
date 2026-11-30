import type { BoardLayout, BoardRow, SingleRow } from './run-board-layout-types'

// Which rows `🏠 runs` draws and the command each runs, read off a laid-out plan
// (`run-board-root-layout.ts` lays the single runs out), so a board drawn where it is watched
// (joshuafolkken/kit#9182) names them without the code that reads the runs.

// What names a single run's row: the layout its rows beside the run sit in, and a single run's own
// board's command.
interface SingleNamed {
	layout?: Pick<BoardLayout, 'singles'> | undefined
	run_name?: string | undefined
}

// A row `🏠 runs` draws: a single run's beside the run, found by the row itself.
function single_of(
	row: BoardRow,
	layout: Pick<BoardLayout, 'singles'> | undefined,
): SingleRow | undefined {
	return layout?.singles?.find((single) => single.row === row)
}

function is_single_row(row: BoardRow, layout: Pick<BoardLayout, 'singles'> | undefined): boolean {
	return single_of(row, layout) !== undefined
}

// The command a single run's row runs: a row beside the run names its own, a single run's own board
// its `run_name`; `undefined` for a `backlogrun`'s row and an earlier run's lane (🧳), which this
// board's run does not run.
function single_name_of(row: BoardRow, run: SingleNamed): string | undefined {
	if (row.is_earlier === true) return undefined

	return single_of(row, run.layout)?.name ?? run.run_name
}

const run_board_single_row = { is_single_row, single_name_of }

export { run_board_single_row }
export type { SingleNamed }
