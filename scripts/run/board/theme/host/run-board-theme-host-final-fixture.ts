import { run_board_cells, type Cells } from '#scripts/run/board/run-board-cells'
import type { TerminalSize } from '#scripts/run/board/run-board-fit'
import { run_board_theme_host_frame, type DrawnFrame } from './run-board-theme-host-frame'
import type {
	Cell,
	FinalCell,
	FinalGrid,
	PartName,
	Point,
	ThemeApi,
	ThemeModule,
	ThemeState,
	ThemeTimeline,
} from './run-board-theme-host-types'

// A theme host frame finished cell by cell (joshuafolkken/kit#8917), the form the confirmed theme demo
// recorded: every cell as [character, painted SGR, background 'r;g;b' or ''], and those cells as kit's
// screen cells. The board itself goes from a drawn frame to style ids in one pass
// (`run-board-theme-host-cells.ts` → `styles_of`); the tests hold the demo's records and that pass to
// this cell-by-cell form, built from the same parts.

const { cells_of, char_id, put, style_id } = run_board_cells
const { drawn, is_washed, painted_of, part_drawn, sgr_of, wash_at, washed } =
	run_board_theme_host_frame

// A cell's painted style, and the theme's wash behind it where the style sets no background of its own.
function final_cell(
	theme: ThemeModule,
	state: ThemeState,
	at: Point,
	[ch, style]: Cell,
): FinalCell {
	const painted = painted_of(theme, style)
	const behind = is_washed(theme, painted) ? washed(wash_at(theme, state, at)) : ''

	return [ch, painted, behind]
}

// A drawn frame with every cell finished.
function finished({ grid, state }: DrawnFrame, theme: ThemeModule): FinalGrid {
	return grid.map((row, y) => row.map((cell, x) => final_cell(theme, state, { x, y }, cell)))
}

// A frame of `timeline` at `tick`, finished.
function frame_of(
	theme: ThemeModule,
	api: ThemeApi,
	timeline: ThemeTimeline,
	tick: number,
): FinalGrid {
	return finished(drawn(theme, api, timeline, tick), theme)
}

// A frame of the theme's opening or ending at `tick`, drawn over its idle board, finished.
function part_frame_of(theme: ThemeModule, api: ThemeApi, name: PartName, tick: number): FinalGrid {
	return finished(part_drawn(theme, api, name, tick), theme)
}

function put_row(cells: Cells, y: number, row: ReadonlyArray<FinalCell>): void {
	for (const [x, cell] of row.slice(0, cells.columns).entries()) {
		put(cells, y * cells.columns + x, char_id(cell[0]), style_id(sgr_of(cell), ''))
	}
}

// A finished frame as kit's screen cells in `size`; outside the frame the cells stay blank.
function cells_of_frame(frame: FinalGrid, size: TerminalSize): Cells {
	const cells = cells_of(size)

	for (const [y, row] of frame.slice(0, size.rows).entries()) put_row(cells, y, row)

	return cells
}

const run_board_theme_host_final_fixture = {
	cells_of_frame,
	finished,
	frame_of,
	part_frame_of,
}

export { run_board_theme_host_final_fixture }
