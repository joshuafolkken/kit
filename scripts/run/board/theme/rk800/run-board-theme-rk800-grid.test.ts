import { run_board_theme_draw } from '#scripts/run/board/theme/run-board-theme-draw'
import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_fixture } from './run-board-theme-rk800-fixture'
import { run_board_theme_rk800_grid } from './run-board-theme-rk800-grid'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's faint grid under a ROW's reconstruction view: its three lines over the rows the
// timeline leaves, its nodes, and the board's own numbers beside the two at the lines' feet.

const { GRID, grid_lines, grid_nodes, readings } = run_board_theme_rk800_grid
const { scrub_of } = run_board_theme_rk800_scrub
const { HOST, draw_at, row_text } = run_board_theme_rk800_fixture
// The demo's ROW with its head waiting at the track's end.
const WAITING = 100
const PANE_TOP = HOST.layout.area_top + 1
const LINES = ['│', '╱', '╲']

// The demo's ROW at `WAITING` on its emptied pane, as the view lays it.
function emptied(): Scrub {
	const scrub = scrub_of(draw_at('r', WAITING))

	run_board_theme_draw.clear_pane(scrub.pane)

	return scrub
}

function pane_rows(scrub: Scrub): Array<string> {
	const { w, h } = scrub.pane.box

	return Array.from({ length: h }, (_, y) => row_text(scrub.pane.grid, PANE_TOP + y).slice(0, w))
}

function count_of(text: string, glyph: string): number {
	return text.split(glyph).length - 1
}

describe('run_board_theme_rk800_grid.readings', () => {
	it('reads the head’s time in seconds and the typing played in hundredths', () => {
		expect(readings(emptied())).toStrictEqual(['4.4', '57'])
	})
})

describe('run_board_theme_rk800_grid.grid_lines', () => {
	it('draws a cell of each line on every row over the timeline, none on its rows', () => {
		const scrub = emptied()
		const rows = scrub.pane.box.h - GRID.kept

		grid_lines(scrub)

		const text = pane_rows(scrub)
		const over = text.slice(0, rows).join('\n')

		expect(LINES.map((glyph) => count_of(over, glyph))).toStrictEqual([rows, rows, rows])
		expect(text.slice(rows).join('').trim()).toBe('')
	})

	it('stands the vertical on one column and leans the diagonals a column a row', () => {
		const scrub = emptied()

		grid_lines(scrub)

		const [first = '', second = ''] = pane_rows(scrub)

		expect(second.indexOf('│')).toBe(first.indexOf('│'))
		expect(second.indexOf('╱')).toBe(first.indexOf('╱') - 1)
		expect(second.indexOf('╲')).toBe(first.indexOf('╲') + 1)
	})

	it('draws nothing on an area with fewer than two rows over the timeline', () => {
		const scrub = emptied()
		const short = { ...scrub.pane, box: { ...scrub.pane.box, h: GRID.kept + 1 } }

		grid_lines({ ...scrub, pane: short })
		grid_nodes({ ...scrub, pane: short })
		expect(pane_rows(scrub).join('').trim()).toBe('')
	})
})

describe('run_board_theme_rk800_grid.grid_nodes', () => {
	it('numbers the nodes at the lines’ feet and leaves two bare ones above', () => {
		const scrub = emptied()
		const foot = scrub.pane.box.h - GRID.kept - 1

		grid_nodes(scrub)

		const text = pane_rows(scrub)

		expect(text[foot]).toContain('•4.4')
		expect(text[foot]).toContain('•57')
		expect(count_of(text[GRID.level] ?? '', '•')).toBe(2)
	})
})
