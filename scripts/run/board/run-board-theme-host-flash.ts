import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_host_hash } from './run-board-theme-host-hash'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { Grid, ThemeState } from './run-board-theme-host-types'

// The theme host's NOTICE beats (joshuafolkken/kit#8917), ported from the confirmed theme demo: the
// trace's bar over the notice text, the start's three flashes and the peak's two sparks.
//
// Each lights on its ticks and is dark on the others. Demo mode's fade switch (`run-board-demo-keys.ts`
// → `FADE_KEY`) lets a lit tick fade out toward the dark one after it, for comparison against the hard
// blink, which stays the look: the whole flash lit at the tick's boundary, as before, then its cells go
// dark one by one in a fixed scatter until none is left at the next boundary — a dissolve, since a
// cell's own colors are not known here (a role's, a wash's, the terminal's ground) to blend toward. The
// trace's bar fades over its last lit tick. Off, and with smoothness off (`state.time` whole), every
// frame is the hard blink's.

const { BOLD, bg, fg, restyle } = run_board_theme_host_grid
const { hash } = run_board_theme_host_hash
const { TRACE_END, TRACE_EVERY, TRACE_ON } = run_board_theme_host_state

const TRACE_INK = fg('10;10;10')
// The start flashes on every other tick for six ticks; the peak sparks on every other for four.
const FLASH_BEAT = 2
const START_TICKS = 6
const PEAK_SPARK_TICKS = 4
// The dissolve's scatter: a cell's place in it, fixed for the board.
const SCATTER_SEED = 9173
const LAST_TRACE_TICK = TRACE_ON - 1

// Whether the lit ticks fade (demo mode's fade switch); off by default.
const fade = { is_on: false }

function is_fade_on(): boolean {
	return fade.is_on
}

// The fade switched on or off; off where none is said.
function set_fade(is_on = false): void {
	fade.is_on = is_on
}

// The share of a fading lit tick's cells still lit at `state.time`: all at its boundary, toward none at
// the next; all while the fade is off.
function lit_share(state: ThemeState): number {
	return fade.is_on ? 1 - (state.time - state.tick) : 1
}

// Whether the cell at (x, y) is still lit with `share` of the cells lit.
function is_lit_cell(x: number, y: number, share: number): boolean {
	return share >= 1 || hash(x, y, SCATTER_SEED) < share
}

// Whether the trace's bar is lit: effects that pulse after the peak pulse with it.
function trace_on(state: ThemeState): boolean {
	const { notice } = state

	return (
		notice.index >= 0 &&
		!notice.is_typing &&
		notice.cooled < TRACE_END &&
		notice.cooled % TRACE_EVERY < TRACE_ON
	)
}

function is_last_trace_tick(state: ThemeState): boolean {
	return state.notice.cooled % TRACE_EVERY === LAST_TRACE_TICK
}

// The bar, in `color`, over the notice text and the cell before it.
function notice_trace(grid: Grid, state: ThemeState, color: string): void {
	if (!trace_on(state)) return
	const { span, total } = state.notice_text
	const share = is_last_trace_tick(state) ? lit_share(state) : 1

	restyle(
		grid,
		(_, x, y) => y === span.y && x >= span.x - 1 && x <= span.x + total && is_lit_cell(x, y, share),
		() => `${TRACE_INK}${BOLD}${bg(color)}`,
	)
}

// The whole screen in `style`, `share` of its cells lit.
function flash_screen(grid: Grid, share: number, style: string): void {
	restyle(
		grid,
		(_, x, y) => is_lit_cell(x, y, share),
		() => style,
	)
}

// Whether a start's flash is lit: on every other whole tick from the notice's own start.
function is_start_lit(state: ThemeState): boolean {
	const { age, index } = state.notice

	return index >= 0 && age < START_TICKS && age % FLASH_BEAT === 0
}

// A NOTICE starting: the whole screen flashes three times.
function start_flash(grid: Grid, state: ThemeState, style: string): void {
	if (is_start_lit(state)) flash_screen(grid, lit_share(state), style)
}

function is_sparking(state: ThemeState): boolean {
	const { notice } = state

	return notice.index >= 0 && !notice.is_typing && notice.cooled < PEAK_SPARK_TICKS
}

function is_peak_lit(state: ThemeState): boolean {
	return is_sparking(state) && state.notice.cooled % FLASH_BEAT === 0
}

// A NOTICE peaking, as the trace's first bar lights: the whole screen sparks twice.
function peak_flash(grid: Grid, state: ThemeState, style: string): void {
	if (is_peak_lit(state)) flash_screen(grid, lit_share(state), style)
}

function is_trace_fading(state: ThemeState): boolean {
	return trace_on(state) && is_last_trace_tick(state)
}

// Whether a flash fades now — the fade on, and a start's flash, a peak's spark or the trace's last lit
// tick — so a theme drawing them moves between ticks (`ThemeModule.moving`). A theme that draws only
// some of the three moves for the others' ticks too: frames that show no change, a few ticks a NOTICE.
function flash_fading(state: ThemeState): boolean {
	if (!fade.is_on) return false

	return is_start_lit(state) || is_peak_lit(state) || is_trace_fading(state)
}

const run_board_theme_host_flash = {
	flash_fading,
	is_fade_on,
	notice_trace,
	peak_flash,
	set_fade,
	start_flash,
	trace_on,
}

export { run_board_theme_host_flash }
