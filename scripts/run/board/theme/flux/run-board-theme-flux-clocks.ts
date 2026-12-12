import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_hash } from '#scripts/run/board/theme/host/run-board-theme-host-hash'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	Grid,
	Point,
	ThemeState,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import {
	run_board_theme_flux_circuit_form,
	type ClockChar,
} from './run-board-theme-flux-circuit-form'
import type { Face, FluxContext, Moment } from './run-board-theme-flux-context'
import { run_board_theme_flux_data, type Rgb } from './run-board-theme-flux-data'
import { run_board_theme_flux_motion } from './run-board-theme-flux-motion'
import { run_board_theme_flux_paint } from './run-board-theme-flux-paint'

// The BTTF theme's time circuits (joshuafolkken/kit#8917): the three circuits left of the figure and
// the header's three clocks in their colors, rolling through the JUMP to the next estimate. Ported
// from the confirmed theme demo's `fixed-v21-theme-bttf.mjs`.

const { CIRCUITS, CIRCUIT_LAMPS, COLON_TICKS, DARK, DIM, HEADER_LAMPS, LAMP_OFF, WHITE } =
	run_board_theme_flux_data
const { FULL_WIDTH, circuit_chars } = run_board_theme_flux_circuit_form
const { paint, scaled } = run_board_theme_flux_paint
const { BOLD, put } = run_board_theme_host_grid
const { hash } = run_board_theme_host_hash
const { NOTICE_END, active } = run_board_theme_host_state
const { WASH_TICKS } = run_board_theme_flux_motion

// The clocks roll from the wash's last tick, the flash's wash lying over them till then.
const ROLL_AT = WASH_TICKS - 1
const ROLL_LEAD = 6
const ROLL_ROW_LAG = 4
const ROLL_PACE = 2
const SPIN_SALT = 40
const DIGIT_SCALE = 10
const DIGIT = /\d/u
const LABEL_LEAD = 3
const LABEL_TRIM = 1
const ROWS_APART = 2
const PHASES = 2
const CIRCUIT_LABELS = ['DESTINATION TIME', 'PRESENT TIME', 'LAST TIME DEPARTED']

// Idle touch: every five seconds one readout, picked afresh, flickers for 6 ticks as if checked.
const CHECK_EVERY = 100
const CHECK_TICKS = 6
const CHECK_SALT = 91

// How a clock's characters are painted: the circuit's color, its lamps' (the colon and the lit AM/PM
// lamp), the colon dark, and the ink added.
interface CharLook {
	color: Rgb
	lamp: Rgb
	is_dark: boolean
	ink: string
}

// The readout's column gap to the figure on its right.
const FIGURE_GAP = 1

function still(text: string): Array<ClockChar> {
	return Array.from(text, (ch) => ({ ch, is_spinning: false }))
}

// The ticks into the jump while the clocks roll, or undefined.
function rolled_t(state: ThemeState, t: number | undefined): number | undefined {
	if (t === undefined || t < ROLL_AT || !active(state.notice, NOTICE_END)) return undefined

	return t
}

// The first `left` digits of `chars` spin white; the rest stand still.
function spun(
	chars: Array<ClockChar>,
	left: number,
	seed: { tick: number; y: number },
): Array<ClockChar> {
	let place = 0

	return chars.map((each, index) => {
		if (!DIGIT.test(each.ch)) return each
		place += 1
		if (place - 1 >= left) return each
		const spin = hash(seed.tick, index, SPIN_SALT + seed.y)

		return { ch: String(Math.floor(spin * DIGIT_SCALE)), is_spinning: true }
	})
}

// A clock's characters: those still rolling spin white, stopping left to right, the row below a
// little after the row above (the demo's `roll_clocks`). The rolled destination holds through the
// NOTICE's effect; after it the circuits show the header's three times again, as the header does.
// The time circuits and the big destination read the dated face; the header its own.
function clock_text(face: Face, y: number, roll: number | undefined): string {
	if (y === 0 && roll !== undefined) return face.next

	return face.texts[y] ?? ''
}

// The clock's text at `y` and how many of its digits still spin.
function rolling(face: Face, moment: Moment, y: number): { text: string; left: number } {
	const roll = rolled_t(moment.state, moment.motion.t)
	const left = roll === undefined ? 0 : (ROLL_AT + ROLL_LEAD + y * ROLL_ROW_LAG - roll) / ROLL_PACE

	return { text: clock_text(face, y, roll), left }
}

function clock_chars(
	context: FluxContext,
	moment: Moment,
	y: number,
	face = context.circuits,
): Array<ClockChar> {
	const { text, left } = rolling(face, moment, y)

	return spun(still(text), left, { tick: moment.tick, y })
}

// A time circuit's readout in the film's form, its year left out where the figure leaves no room.
function circuit_clock(context: FluxContext, moment: Moment, y: number): Array<ClockChar> {
	const { text, left } = rolling(context.circuits, moment, y)
	const has_year = FULL_WIDTH + FIGURE_GAP <= context.figure.column - context.layout.px

	return spun(circuit_chars(text, has_year), left, { tick: moment.tick, y })
}

function lamp_color(each: ClockChar, look: CharLook): Rgb {
	if (each.role === 'label') return scaled(look.color, DIM)
	if (each.role === 'off') return LAMP_OFF

	return each.ch === ':' && look.is_dark ? scaled(look.lamp, DARK) : look.lamp
}

// A character's color: spinning white, the colon and the AM/PM lamp in the lamps', the rest the
// circuit's.
function char_color(each: ClockChar, look: CharLook): Rgb {
	if (each.is_spinning) return WHITE
	if (each.ch === ':' || each.role !== undefined) return lamp_color(each, look)

	return look.color
}

// A clock's characters from `at`, each in its color: `ink` is added to each (BOLD, or '').
function put_chars(grid: Grid, at: Point, chars: Array<ClockChar>, look: CharLook): void {
	for (const [index, each] of chars.entries()) {
		const style = paint(char_color(each, look)) + look.ink

		put(grid, { y: at.y, x: at.x + index }, each.ch, style)
	}
}

function checked_of(state: ThemeState, tick: number): number {
	const is_held = active(state.notice, NOTICE_END) || tick % CHECK_EVERY >= CHECK_TICKS
	const pick = hash(Math.floor(tick / CHECK_EVERY), 0, CHECK_SALT)

	if (is_held || tick % PHASES === 0) return -1

	return Math.floor(pick * CIRCUITS.length)
}

function is_dark_at(tick: number): boolean {
	return Math.floor(tick / COLON_TICKS) % PHASES === 1
}

// Circuit `y`'s color in `colors`.
function row_of(colors: ReadonlyArray<Rgb>, y: number): Rgb {
	return colors[y] ?? WHITE
}

// The panel's left part: each circuit's label dim and its clock lit, the colon and the AM/PM lamp in
// the film's lamp color, the colon dark every other half second.
function draw_circuit(context: FluxContext, grid: Grid, moment: Moment, y: number): void {
	const { area_top, px } = context.layout
	const color = row_of(CIRCUITS, y)
	const lamp = row_of(CIRCUIT_LAMPS, y)
	const shade = y === checked_of(moment.state, moment.tick) ? DARK : 1
	const label_at = { y: area_top + 1 + ROWS_APART * y, x: px }
	const look = {
		color: scaled(color, shade),
		lamp: scaled(lamp, shade),
		is_dark: is_dark_at(moment.tick),
		ink: BOLD,
	}

	put(grid, label_at, CIRCUIT_LABELS[y] ?? '', paint(scaled(color, DIM)))
	put_chars(grid, { y: label_at.y + 1, x: px }, circuit_clock(context, moment, y), look)
}

// The panel's left part: each circuit's label dim and its clock lit, the colon dark every other
// half second. Their six rows fit the smallest panel a theme is drawn on (`run-board-theme-layout.ts`).
function draw_circuits(context: FluxContext, grid: Grid, moment: Moment): void {
	for (const y of CIRCUITS.keys()) draw_circuit(context, grid, moment, y)
}

function header_chars(context: FluxContext, moment: Moment, y: number): Array<ClockChar> {
	if (active(moment.state.notice, NOTICE_END)) {
		return clock_chars(context, moment, y, context.header)
	}

	return still(context.header.texts[y] ?? '')
}

function header_clock(context: FluxContext, grid: Grid, moment: Moment, y: number): void {
	const color = CIRCUITS[y] ?? WHITE
	const x = context.clocks[y]?.x ?? -1

	if (x < 0) return
	const lead = context.api.plain(y).slice(x - LABEL_LEAD, x - LABEL_TRIM)
	// The host leaves a painted colon alone, so the clock darkens its own on the host's beat.
	const look = { color, lamp: row_of(HEADER_LAMPS, y), is_dark: is_dark_at(moment.tick), ink: '' }

	put(grid, { y, x: x - LABEL_LEAD }, lead, paint(color))
	put_chars(grid, { y, x }, header_chars(context, moment, y), look)
}

// The header's three clocks in their circuits' colors (the theme's palette); during a NOTICE they
// roll with the rest.
function header_clocks(context: FluxContext, grid: Grid, moment: Moment): void {
	for (const y of CIRCUITS.keys()) header_clock(context, grid, moment, y)
}

const run_board_theme_flux_clocks = {
	ROLL_AT,
	char_color,
	checked_of,
	clock_chars,
	draw_circuits,
	header_clocks,
	is_dark_at,
}

export { run_board_theme_flux_clocks }
export type { CharLook }

export { type ClockChar } from './run-board-theme-flux-circuit-form'
