import { run_board_theme_host_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-fixture'
import { run_board_theme_host_frame } from '#scripts/run/board/theme/host/run-board-theme-host-frame'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { Cell, Grid } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { ThemeDraw } from '#scripts/run/board/theme/run-board-theme-draw'
import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_led } from './run-board-theme-rk800-led'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'

// joshuafolkken/kit#9096: the rk800 theme's lanes as LEDs — a mark in its role's LED, a running
// lane's ring yellow, every other cell left as the host laid it.

const { HOST } = run_board_theme_host_fixture
const { state_of } = run_board_theme_host_state
const { SPINNER, leds, still_rings } = run_board_theme_rk800_led
const { spinner_frame } = run_board_theme_host_frame
const { cell_at, set_cell } = run_board_theme_host_grid
const { RGB } = run_board_theme_rk800_data
const { bold } = run_board_theme_rk800_parts
// The demo's first lane row carries an `ok` mark (`SH`) five columns in; its second a `hi` one.
const OK_ROW = 14
const HI_ROW = 15
const MARK_X = 5

function board_copy(): Grid {
	return HOST.board.map((row) => row.map((cell): Cell => [cell[0], cell[1]]))
}

// A draw of `grid` at `tick`, its state's time with it.
function draw_of(grid: Grid, tick = 0): ThemeDraw {
	return { api: HOST.api, grid, s: state_of(HOST.layout, HOST.events.i, tick), tick }
}

// A tick whose ring frame is not tick 0's, and the cells a ring is laid on: the signs column's and a
// running lane's.
const LATER = 30
const [HELD, TURNED] = [spinner_frame(SPINNER, 0), spinner_frame(SPINNER, LATER)]
const RING_CELLS = [
	{ y: 2, x: HOST.layout.sign_x },
	{ y: OK_ROW, x: HOST.layout.lane_spin_x },
]

// The board with `glyph` in `style` on each ring's cell.
function ringed(glyph: string, style: string): Grid {
	const grid = board_copy()

	for (const at of RING_CELLS) set_cell(grid, at, [glyph, style])

	return grid
}

function rings(grid: Grid): Array<Cell> {
	return RING_CELLS.map((at) => cell_at(grid, at.y, at.x))
}

describe('run_board_theme_rk800_led.still_rings', () => {
	it('stands every ring the host laid on the frame of the tick time stopped at', () => {
		const grid = ringed(TURNED, 'body')

		still_rings(draw_of(grid, LATER), 0)

		expect(TURNED).not.toBe(HELD)
		expect(rings(grid)).toStrictEqual([
			[HELD, 'body'],
			[HELD, 'body'],
		])
	})

	it('leaves the rings on the tick’s own frame while they are not held', () => {
		const grid = ringed(TURNED, 'body')

		still_rings(draw_of(grid, LATER), LATER)

		expect(rings(grid)).toStrictEqual([
			[TURNED, 'body'],
			[TURNED, 'body'],
		])
	})

	it('leaves alone a cell out of the host’s role and one holding another glyph', () => {
		const taken = ringed(TURNED, 'hi')
		const other = ringed('x', 'body')

		still_rings(draw_of(taken, LATER), 0)
		still_rings(draw_of(other, LATER), 0)

		expect(rings(taken)).toStrictEqual(rings(ringed(TURNED, 'hi')))
		expect(rings(other)).toStrictEqual(rings(ringed('x', 'body')))
	})
})

describe('run_board_theme_rk800_led.leds', () => {
	it('lights an ok mark blue and keeps its letters', () => {
		const grid = board_copy()

		leds(draw_of(grid))
		expect(grid[OK_ROW]?.slice(MARK_X, MARK_X + 2)).toStrictEqual([
			['S', bold(RGB.blue)],
			['H', bold(RGB.blue)],
		])
	})

	it('leaves a mark in a role with no LED as the host laid it', () => {
		const grid = board_copy()

		leds(draw_of(grid))
		expect(grid[HI_ROW]).toStrictEqual(HOST.board[HI_ROW])
	})

	it('turns a running lane ring yellow where the host laid a spinner glyph', () => {
		const grid = board_copy()
		const at = HOST.layout.lane_spin_x
		const [glyph = ''] = [...SPINNER]
		const row = grid[OK_ROW] ?? []

		row[at] = [glyph, 'body']
		leds(draw_of(grid))
		expect(row[at]).toStrictEqual([glyph, bold(RGB.yellow)])
	})

	it('leaves a ring cell alone that holds no spinner glyph', () => {
		const grid = board_copy()
		const at = HOST.layout.lane_spin_x
		const row = grid[OK_ROW] ?? []

		row[at] = ['x', 'body']
		leds(draw_of(grid))
		expect(row[at]).toStrictEqual(['x', 'body'])
	})
})
