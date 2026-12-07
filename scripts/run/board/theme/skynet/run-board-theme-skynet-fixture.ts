import { run_board_theme_host_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-fixture'
import type { DemoKey } from '#scripts/run/board/theme/host/run-board-theme-host-sample'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	Cell,
	Grid,
	ThemeLayout,
	ThemeState,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { SkynetDraw } from './run-board-theme-skynet-data'

// The TERMINATOR theme's test fixture (joshuafolkken/kit#8917): a frame being drawn on the demo's
// board at a tick of one of its events, and a grid row as text.

const { HOST } = run_board_theme_host_fixture
const { state_of } = run_board_theme_host_state

// A fresh grid of the demo's untouched board, its cells copied so a test may draw on it.
function fresh_grid(): Grid {
	return HOST.api.board.map((row) => row.map(([ch, style]): [string, string] => [ch, style]))
}

// The demo's `event` at `tick`, drawn onto a fresh grid.
function draw_at(event: DemoKey, tick: number): SkynetDraw {
	const state = state_of(HOST.layout, HOST.events[event], tick)

	return { api: HOST.api, grid: fresh_grid(), s: state, tick }
}

function row_text(grid: Grid, y: number): string {
	return (grid[y] ?? []).map(([ch]) => ch).join('')
}

// A `width` by `height` grid of blanks in no style, for a part drawn on its own.
function blank_grid(width: number, height: number): Grid {
	return Array.from({ length: height }, () => Array.from({ length: width }, (): Cell => [' ', '']))
}

// The demo's layout at `width` by `height` cells.
function layout_of(width: number, height: number): ThemeLayout {
	return { ...HOST.layout, w: width, h: height }
}

// The idle state at `time` ticks, fractions included: what a part's frame reads its moment from.
function state_at(time: number): ThemeState {
	const tick = Math.floor(time)

	return { ...state_of(HOST.layout, HOST.events.i, tick), tick, time }
}

// The style of the cell at `x`, `y`.
function style_at(grid: Grid, x: number, y: number): string {
	return grid[y]?.[x]?.[1] ?? ''
}

const run_board_theme_skynet_fixture = {
	HOST,
	blank_grid,
	draw_at,
	fresh_grid,
	layout_of,
	row_text,
	state_at,
	style_at,
}

export { run_board_theme_skynet_fixture }
