import { describe, expect, it } from 'vitest'
import { run_board_theme_host_fixture } from './run-board-theme-host-fixture'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_host_settle } from './run-board-theme-host-settle'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { Cell, Channel, Grid, ThemeColors, ThemeState } from './run-board-theme-host-types'

// joshuafolkken/kit#8917 (the confirmed specification §2): once its last letter lands, the progress
// line settles over three seconds from the typing color back to the board's own colors; a ROW's newest
// cells settle over half a second, only while the run is smooth.

const {
	ROW_SETTLE_TICKS,
	SETTLE_TICKS,
	is_settling,
	is_tail_typed,
	look_of,
	settle_typed,
	since_of,
} = run_board_theme_host_settle
const { HOST } = run_board_theme_host_fixture
const { cell_at, fg, mixed, set_cell } = run_board_theme_host_grid
const { state_of: host_state } = run_board_theme_host_state
const COLORS: ThemeColors = {
	body: '10;10;10',
	rule: '20;20;20',
	ok: '30;30;30',
	red: '40;40;40',
	warn: '50;50;50',
	hi: '60;60;60',
	type: '250;250;250',
	notice: '70;70;70',
}
const SPAN = { y: 2, x: 10, end: 14 }
const AT = { y: SPAN.y, x: SPAN.x }
const ROW_SPAN = { y: 4, x: 10, end: 20 }
const ROW_LENGTH = 6
const ICON_LEAD = 3
const HALF = 0.5

function channel_of(cooled: number, is_typing = false): Channel {
	return {
		name: 'progress',
		index: 0,
		is_typing,
		length: 4,
		total: 4,
		cooled,
		start: 0,
		start_tick: 0,
		age: cooled,
		lapse: 0,
		time: 0,
		tick: 0,
		span: SPAN,
		text: 'done',
		letter_ms: run_board_theme_host_state.LETTER_MS,
		icon: undefined,
	}
}

function row_of(cooled: number): Channel {
	return {
		...channel_of(cooled),
		name: 'row',
		length: ROW_LENGTH,
		total: ROW_LENGTH,
		span: ROW_SPAN,
	}
}

function state_of(cooled: number): ThemeState {
	return { ...host_state(HOST.layout, HOST.events.p, 0), progress: channel_of(cooled) }
}

// A state whose only typed text is a ROW `cooled` ticks past its last letter, the run smooth or not.
function row_state(cooled: number, is_smooth: boolean): ThemeState {
	const state = host_state(HOST.layout, HOST.events.r, 0)

	return {
		...state,
		event: { ...state.event, is_smooth },
		progress: { ...channel_of(0), index: -1 },
		row: row_of(cooled),
	}
}

function board_copy(): Grid {
	return HOST.api.board.map((row) => row.map(([ch, style]): Cell => [ch, style]))
}

// The progress line's cell at its first letter after a settle `cooled` ticks in, the line typed
// in the typing role.
function settled_at(cooled: number): Cell {
	const grid = board_copy()

	for (let x = SPAN.x - ICON_LEAD; x < SPAN.end; x++) {
		set_cell(grid, { y: SPAN.y, x }, ['x', 'type'])
	}

	settle_typed({ grid, api: HOST.api, state: state_of(cooled) }, COLORS)

	return cell_at(grid, AT.y, AT.x)
}

// The ROW's last typed cell after `state`'s settle, its whole row laid in the typing role.
function row_settled(state: ThemeState): Cell {
	const grid = board_copy()

	for (let { x } = ROW_SPAN; x < ROW_SPAN.end; x++) {
		set_cell(grid, { y: ROW_SPAN.y, x }, ['x', 'type'])
	}

	settle_typed({ grid, api: HOST.api, state }, COLORS)

	return cell_at(grid, ROW_SPAN.y, ROW_SPAN.x + ROW_LENGTH - 1)
}

function base_rgb(): string {
	return look_of(cell_at(HOST.api.board, AT.y, AT.x)[1], COLORS).rgb
}

describe('run_board_theme_host_settle.since_of', () => {
	it('counts nothing while the line types or before it starts', () => {
		expect(since_of(channel_of(5, true))).toBeUndefined()
		expect(since_of({ ...channel_of(5), index: -1 })).toBeUndefined()
		expect(since_of(channel_of(5))).toBe(5)
	})
})

describe('run_board_theme_host_settle.look_of', () => {
	it('reads a true color as is, a role through the theme’s colors', () => {
		expect(look_of(fg('1;2;3'), COLORS)).toStrictEqual({ rgb: '1;2;3', ink: '' })
		expect(look_of('hi', COLORS).rgb).toBe(COLORS.hi)
		expect(look_of('nothing', COLORS).rgb).toBe(COLORS.body)
	})
})

describe('run_board_theme_host_settle.settle_typed — the progress line', () => {
	it('starts from the typing color and blends halfway by a second and a half', () => {
		expect(settled_at(0)[1]).toContain(mixed(COLORS.type, base_rgb(), 0))
		expect(settled_at(SETTLE_TICKS * HALF)[1]).toContain(mixed(COLORS.type, base_rgb(), HALF))
	})

	it('gives the base style back at three seconds, the characters kept', () => {
		const [, base] = cell_at(HOST.api.board, AT.y, AT.x)

		expect(SETTLE_TICKS).toBe(60)
		expect(settled_at(SETTLE_TICKS)).toStrictEqual(['x', base])
	})

	it('leaves a theme’s own drawing over the line', () => {
		const grid = board_copy()

		set_cell(grid, AT, ['T', 'red'])
		settle_typed({ grid, api: HOST.api, state: state_of(SETTLE_TICKS) }, COLORS)

		expect(cell_at(grid, AT.y, AT.x)).toStrictEqual(['T', 'red'])
	})

	it('blends on between ticks by the share of the tick gone by', () => {
		const state = state_of(0)
		const progress = { ...state.progress, time: HALF, tick: 0 }
		const grid = board_copy()

		set_cell(grid, AT, ['x', 'type'])
		settle_typed({ grid, api: HOST.api, state: { ...state, progress } }, COLORS)

		expect(cell_at(grid, AT.y, AT.x)[1]).toContain(
			mixed(COLORS.type, base_rgb(), HALF / SETTLE_TICKS),
		)
	})
})

describe('run_board_theme_host_settle — a ROW’s newest cells', () => {
	it('settle over ten ticks while the run is smooth', () => {
		expect(ROW_SETTLE_TICKS).toBe(10)
		expect(is_tail_typed(row_state(0, true))).toBe(true)
		expect(is_settling(row_state(ROW_SETTLE_TICKS - 1, true))).toBe(true)
		expect(is_tail_typed(row_state(ROW_SETTLE_TICKS, true))).toBe(false)
	})

	it('do not settle with smoothness off: they leave the typing color with the cursor', () => {
		expect(is_tail_typed(row_state(0, false))).toBe(false)
		expect(is_settling(row_state(0, false))).toBe(false)
		expect(row_settled(row_state(0, false))).toStrictEqual(['x', 'type'])
	})

	it('blend the newest cells from the typing color toward the row’s own', () => {
		const [, style] = row_settled(row_state(ROW_SETTLE_TICKS * HALF, true))

		expect(style).not.toBe('type')
		expect(style).toContain('38;2;')
	})
})
