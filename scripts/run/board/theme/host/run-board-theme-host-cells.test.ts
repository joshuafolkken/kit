import { run_board_cells } from '#scripts/run/board/run-board-cells'
import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'
import { run_board_theme_defs } from '#scripts/run/board/theme/run-board-theme-defs'
import { run_board_theme_registry } from '#scripts/run/board/theme/run-board-theme-registry'
import { describe, expect, it } from 'vitest'
import { run_board_theme_host_cells } from './run-board-theme-host-cells'
import { run_board_theme_host_final_fixture } from './run-board-theme-host-final-fixture'
import { run_board_theme_host_fixture } from './run-board-theme-host-fixture'
import { run_board_theme_host_frame, type DrawnFrame } from './run-board-theme-host-frame'
import type { DemoKey } from './run-board-theme-host-sample'
import { run_board_theme_host_snap_fixture } from './run-board-theme-host-snap-fixture'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { Grid, ThemeModule } from './run-board-theme-host-types'

const { CSI } = run_board_control_characters

// joshuafolkken/kit#8917: a theme host frame's style ids, worked out in one pass over the drawn frame.
// Each id is the whole SGR of the cell finished on its own — the painted style with the wash last —
// and every theme's frames give the ids the cell-by-cell finish gives.

const { styles_of } = run_board_theme_host_cells
const { cells_of_frame, finished } = run_board_theme_host_final_fixture
const { HOST } = run_board_theme_host_fixture
const { drawn, part_drawn } = run_board_theme_host_frame
const { CHECK_EVENTS, check_ticks, theme_of } = run_board_theme_host_snap_fixture
const { fg } = HOST.api
const { style_of } = run_board_cells
const PALE = '255;240;220'
const COLORS = {
	body: '255;150;30',
	rule: '140;70;0',
	ok: '120;255;150',
	red: '255;50;40',
	warn: '255;210;0',
	hi: PALE,
	type: '255;235;200',
	notice: PALE,
}
const PLAIN: ThemeModule = { name: 'PROBE', colors: COLORS, draw: () => undefined }
// The first column unwashed, the rest washed '7;8;250' — '6;6;252' in steps of six.
const WASHED: ThemeModule = { ...PLAIN, background: (x) => (x === 0 ? undefined : '7;8;250') }
const WASH_SGR = `${CSI}48;2;6;6;252m`
const RAW = `${CSI}38;2;1;2;3m`
const RAW_ON_BACKGROUND = `${RAW}${CSI}48;2;4;5;6m`
const GRID: Grid = [
	[
		['a', 'body'],
		['b', 'rule:dim'],
		['c', RAW],
		['d', RAW_ON_BACKGROUND],
	],
	[['e', 'body']],
]
const SIZE = { rows: 3, columns: 5 }
const DEMO_SIZE = { rows: HOST.layout.h, columns: HOST.layout.w }
// Every tenth of the demo's checked ticks of each event, opening and ending.
const TICK_STRIDE = 10
const HEAVY_TIMEOUT_MS = 60_000

function frame_of(grid: Grid): DrawnFrame {
	const state = run_board_theme_host_state.state_of(HOST.layout, HOST.events.i, 0)

	return { grid, state, is_moving: false, next_time: Infinity }
}

function codes_of(theme: ThemeModule, size = SIZE): Array<string> {
	return Array.from(styles_of(frame_of(GRID), theme, size, false), (id) => style_of(id).sgr)
}

describe('run_board_theme_host_cells.styles_of', () => {
	it('paints role keys, keeps raw styles, and washes only cells whose style sets no background', () => {
		expect(codes_of(WASHED).slice(0, 4)).toStrictEqual([
			fg(COLORS.body),
			`${fg(COLORS.rule)}${CSI}2m${WASH_SGR}`,
			`${RAW}${WASH_SGR}`,
			RAW_ON_BACKGROUND,
		])
	})

	it('washes nothing for a theme with no background', () => {
		expect(codes_of(PLAIN).slice(0, 4)).toStrictEqual([
			fg(COLORS.body),
			`${fg(COLORS.rule)}${CSI}2m`,
			RAW,
			RAW_ON_BACKGROUND,
		])
	})

	it('tells cells apart that differ in their wash alone, and gives one id to cells alike', () => {
		const styles = styles_of(frame_of(GRID), WASHED, SIZE, false)
		const bodies: Grid = [
			[
				['a', 'body'],
				['a', 'body'],
			],
		]
		const [unwashed, washed] = styles_of(frame_of(bodies), WASHED, SIZE, false)

		expect(washed).not.toBe(unwashed)
		expect(styles[SIZE.columns]).toBe(styles[0])
	})
})

describe('run_board_theme_host_cells.styles_of — the layout', () => {
	it('leaves 0 outside the frame and drops what lies past the size', () => {
		const styles = styles_of(frame_of(GRID), PLAIN, SIZE, false)

		expect(styles.slice(4, SIZE.columns)).toStrictEqual(new Uint16Array(1))
		expect(styles.slice(SIZE.columns + 1)).toStrictEqual(new Uint16Array(SIZE.columns * 2 - 1))
		expect(styles_of(frame_of(GRID), PLAIN, { rows: 1, columns: 1 }, false)).toHaveLength(1)
	})
})

// The demo board's frame of `event` at `tick` as `theme` drew it: an opening or ending over the idle
// board.
function drawn_at(theme: ThemeModule, event: DemoKey, tick: number): DrawnFrame {
	const timeline = HOST.events[event]

	if (timeline.part) return part_drawn(theme, HOST.api, timeline.part, tick)

	return drawn(theme, HOST.api, timeline, tick)
}

// The frames of `theme` whose one-pass ids differ from the cell-by-cell finish, by event and tick.
function differing(theme: ThemeModule): Array<string> {
	const keys = CHECK_EVENTS.flatMap((event) =>
		check_ticks(theme, event)
			.filter((tick) => tick % TICK_STRIDE === 0)
			.map((tick) => ({ event, tick, frame: drawn_at(theme, event, tick) })),
	)

	return keys
		.filter(({ frame }) => {
			const expected = cells_of_frame(finished(frame, theme), DEMO_SIZE).styles

			return styles_of(frame, theme, DEMO_SIZE, false).some((id, index) => id !== expected[index])
		})
		.map(({ event, tick }) => `${event}${String(tick)}`)
}

describe('run_board_theme_host_cells.styles_of — every theme against the cell-by-cell finish', () => {
	it.each(run_board_theme_defs.THEME_VALUES.filter((value) => value !== ''))(
		'gives %s the ids of its finished cells',
		(value) => {
			const factory = run_board_theme_registry.factory_of(value)

			if (factory === undefined) throw new Error(`no theme ${value}`)

			expect(differing(theme_of(factory))).toStrictEqual([])
		},
		HEAVY_TIMEOUT_MS,
	)
})
