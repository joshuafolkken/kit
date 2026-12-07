import { run_board_theme_host_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-fixture'
import type { DemoKey } from '#scripts/run/board/theme/host/run-board-theme-host-sample'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { Grid, ThemeState } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import {
	run_board_theme_flux_context,
	type FluxContext,
	type Moment,
} from './run-board-theme-flux-context'
import { run_board_theme_flux_motion } from './run-board-theme-flux-motion'

// The BTTF theme's unit tests' board (joshuafolkken/kit#8917): the confirmed demo's board, layout and
// events, the theme's context for it, and the state and moment of an event at a tick.

const { HOST } = run_board_theme_host_fixture
const { state_of } = run_board_theme_host_state

const CONTEXT: FluxContext = run_board_theme_flux_context.context_of(HOST.api)

// A fresh copy of the demo's untouched board, to draw on.
function board_grid(): Grid {
	return HOST.board.map((row) => [...row])
}

function state_at(event: DemoKey, tick: number): ThemeState {
	return state_of(HOST.layout, HOST.events[event], tick)
}

function moment_at(event: DemoKey, tick: number): Moment {
	const state = state_at(event, tick)

	return { state, motion: run_board_theme_flux_motion.motion_of(state), tick }
}

// The NOTICE as the live board plays it, on the theme's own run-up (`ThemeModule.peak_ticks`).
function live_notice_at(tick: number): Moment {
	const state = state_of(HOST.layout, HOST.events.n, tick, {
		peak_ticks: run_board_theme_flux_motion.JUMP_TICKS,
	})

	return { state, motion: run_board_theme_flux_motion.motion_of(state), tick }
}

// The tick of the live NOTICE's jump: its run-up past the notice's start.
const LIVE_JUMP_TICK = Array.from({ length: run_board_theme_flux_motion.NOTICE_TICKS }).findIndex(
	(_, tick) => live_notice_at(tick).motion.t === 0,
)

// The characters of row `y` of `grid`.
function row_text(grid: Grid, y: number): string {
	return (grid[y] ?? []).map(([ch]) => ch).join('')
}

const run_board_theme_flux_fixture = {
	CONTEXT,
	HOST,
	LIVE_JUMP_TICK,
	board_grid,
	live_notice_at,
	moment_at,
	row_text,
	state_at,
}

export { run_board_theme_flux_fixture }
