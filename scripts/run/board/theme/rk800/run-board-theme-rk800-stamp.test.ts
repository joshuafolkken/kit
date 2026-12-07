import { run_board_theme_host_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-fixture'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { Cell, Grid } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { ThemeDraw } from '#scripts/run/board/theme/run-board-theme-draw'
import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_mode } from './run-board-theme-rk800-mode'
import { run_board_theme_rk800_stamp } from './run-board-theme-rk800-stamp'

// joshuafolkken/kit#9096: the rk800 theme's ROW — the board in scan mode, the data giving way to
// the reconstruction view once it starts, the view closing as the ROW ends, and the tick the rest of
// the board is held at meanwhile.

const { HOST } = run_board_theme_host_fixture
const { state_of } = run_board_theme_host_state
const { held_since, is_stamping, stamp } = run_board_theme_rk800_stamp
const { STAMP } = run_board_theme_rk800_data
const { VIEW } = run_board_theme_rk800_mode
// The demo's events start typing on tick 10; its ROW's lane has typed by tick 140.
const EVENT_START = 10
const TYPED = 140
const VIEWED = EVENT_START + 30
const LONG_AFTER = 400
const { area_top, area_end } = HOST.layout

function draw_at(key: 'i' | 'r', tick: number): ThemeDraw {
	const grid = HOST.board.map((row) => row.map((cell): Cell => [cell[0], cell[1]]))

	return { api: HOST.api, grid, s: state_of(HOST.layout, HOST.events[key], tick), tick }
}

function stamped_at(tick: number): Grid {
	const draw = draw_at('r', tick)

	stamp(draw)

	return draw.grid
}

// The area's rows as text.
function area_text(grid: Grid): string {
	const rows = grid.slice(area_top + 1, area_end + 1)

	return rows.map((row) => row.map(([ch]) => ch).join('')).join('\n')
}

function stamping_at(key: 'i' | 'r', tick: number): boolean {
	return is_stamping(state_of(HOST.layout, HOST.events[key], tick))
}

describe('run_board_theme_rk800_stamp.is_stamping', () => {
	it('stamps from the ROW start until its tail has passed', () => {
		const at = stamping_at

		expect([
			at('r', EVENT_START - 1),
			at('r', EVENT_START),
			at('r', LONG_AFTER),
			at('i', EVENT_START),
		]).toStrictEqual([false, true, false, false])
	})
})

describe('run_board_theme_rk800_stamp.stamp', () => {
	it('restyles the board in scan mode and keeps its words until the view starts', () => {
		const grid = stamped_at(EVENT_START + VIEW.from - 1)

		expect(area_text(grid)).toBe(area_text(HOST.board))
		expect(grid).not.toStrictEqual(HOST.board)
	})

	it('gives the data to the reconstruction view: its timeline and the panel’s objective', () => {
		const text = area_text(stamped_at(VIEWED))

		expect(text).toContain(STAMP.open)
		expect(text).toContain('EVENTS ANALYZED 0/1')
		expect(text).toContain('INVESTIGATE THE NEW LANE')
	})

	it('closes the view as the ROW ends, the board’s words back', () => {
		const grid = stamped_at(TYPED + STAMP.tail - 1)

		expect(area_text(grid)).toBe(area_text(HOST.board))
	})
})

describe('run_board_theme_rk800_stamp.held_since', () => {
	it('holds the rest of the board at the ROW’s first tick while its view stands', () => {
		expect(held_since(draw_at('r', VIEWED))).toBe(EVENT_START)
		expect(held_since(draw_at('r', TYPED + STAMP.tail - 1))).toBeUndefined()
	})

	it('holds nothing outside a ROW', () => {
		expect([held_since(draw_at('r', LONG_AFTER)), held_since(draw_at('i', VIEWED))]).toStrictEqual([
			undefined,
			undefined,
		])
	})
})
