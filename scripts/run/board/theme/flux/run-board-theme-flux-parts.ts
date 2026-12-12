import { run_board_sound_flux_circuits_on } from '#scripts/run/board/sound/run-board-sound-flux-circuits-on'
import { run_board_sound_flux_re_entry } from '#scripts/run/board/sound/run-board-sound-flux-re-entry'
import { run_board_sound_keypad } from '#scripts/run/board/sound/run-board-sound-keypad'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	Grid,
	ThemePart,
	ThemeState,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { FluxContext } from './run-board-theme-flux-context'
import { run_board_theme_flux_data } from './run-board-theme-flux-data'
import { run_board_theme_flux_figure } from './run-board-theme-flux-figure'
import { run_board_theme_flux_gauge } from './run-board-theme-flux-gauge'
import { run_board_theme_flux_jump } from './run-board-theme-flux-jump'
import {
	run_board_theme_flux_motion,
	type Motion,
	type MotionState,
} from './run-board-theme-flux-motion'
import { run_board_theme_flux_paint } from './run-board-theme-flux-paint'
import { run_board_theme_flux_run } from './run-board-theme-flux-run'

// The BTTF theme's opening and ending (joshuafolkken/kit#8917): the keypad line, then the board's
// arrival; and the departure, built from the JUMP's own parts. Ported from the confirmed theme demo's
// `fixed-v21-theme-bttf.mjs`.

const { BODY, KEYPAD_LETTER_MS, WHITE } = run_board_theme_flux_data
const { draw_figure, speed_line } = run_board_theme_flux_figure
const { range_of } = run_board_theme_flux_gauge
const {
	FIRE_TICKS,
	TRAIL_COLUMNS_PER_TICK,
	burn_trails,
	is_burning,
	thaw,
	tint_of,
	trail_t,
	wash,
} = run_board_theme_flux_jump
const { THAW_TICKS, TOP_SPEED, cruise_of, lapse_of, motion_of } = run_board_theme_flux_motion
const { paint, scaled } = run_board_theme_flux_paint
const { draw_arcs, draw_bolts } = run_board_theme_flux_run
const { put } = run_board_theme_host_grid
const { TICK_MS, channel, letters_at, step_after, typing_ticks } = run_board_theme_host_state

// The opening in the user's order (2026-12-07), each stage on its own sound: the empty screen and its
// cursor while the time circuits switch on ("zukyuun · kyu-kyu"); a short pause; main's bttf intro
// line (`run_board_sound_keypad.LINE`, at `KEYPAD_LETTER_MS`) typed at the top left as
// `run-board-intro.ts` did, the diode beeping under it; a short wait on the typed line; then the
// arrival (`run-board-jump.ts` ARRIVE_FLASHES, THAW_AT; `run-board-jump-paint.ts` `arrive_cells`) on
// the gauges' "buun", as long as it: the board black, lit by three flashes each whiter than the last,
// the third on the buun's swell, then thawing from ice white while the speed brakes from 88.
const { BUUN_MS, SWITCHED_ON_MS } = run_board_sound_flux_circuits_on
const INTRO_LINE = run_board_sound_keypad.LINE
// The pause between the kyu-kyu and the first letter, and the wait on the typed line before the buun.
const TYPE_PAUSE_MS = 400
const BUUN_WAIT_MS = 400
const INTRO_AT = Math.ceil((SWITCHED_ON_MS + TYPE_PAUSE_MS) / TICK_MS)
const INTRO_TICKS = typing_ticks(INTRO_LINE.length, KEYPAD_LETTER_MS)
const INTRO_END = INTRO_AT + INTRO_TICKS
const ARRIVE_AT = INTRO_END + Math.round(BUUN_WAIT_MS / TICK_MS)
const FLASH_ONE = 0.35
const FLASH_TWO = 0.65
const ARRIVE_FLASHES = [
	{ start: 2, ticks: 2, level: FLASH_ONE },
	{ start: 6, ticks: 2, level: FLASH_TWO },
	{ start: 10, ticks: 3, level: 1 },
]
const THAW_AT = 13
const ARRIVE_TICKS = Math.round(BUUN_MS / TICK_MS)
const ARRIVE_THAW = ARRIVE_TICKS - THAW_AT
const CURSOR = '█'

// No demo or main code has a bttf exit, so this is built from the JUMP's own parts on the RE-ENTRY's
// own moments (`run-board-sound-flux-re-entry.ts`; the user's choice, 2026-12-07): one tick of the
// board at speed with its bolts, the flash on the RE-ENTRY's crack, the flash's wash through the roar
// until its dip, then the board gone as the rumble breaks in and the twin fire trails burning out on
// the empty screen through the rest of the sound; the ENDING ends as the later of the two ends.
const { CRACK_MS, DIP_MS, END_MS } = run_board_sound_flux_re_entry
const DEPART_RUN = Math.max(1, Math.ceil(CRACK_MS / TICK_MS))
// When the RE-ENTRY starts: its crack on the flash.
const RE_ENTRY_AT_MS = DEPART_RUN * TICK_MS - CRACK_MS
const DEPART_WASH_TICKS = Math.ceil(DIP_MS / TICK_MS)
// The sound's ticks after the flash.
const SOUND_TICKS = Math.ceil((END_MS - CRACK_MS) / TICK_MS)

function blank_all(context: FluxContext, grid: Grid): void {
	for (let y = 0; y < grid.length; y++) context.api.blank_row(grid, y)
}

// The keypad line typed `time` ticks into the opening.
function intro_line(context: FluxContext, grid: Grid, time: number): void {
	const shown = INTRO_LINE.slice(0, letters_at(time, KEYPAD_LETTER_MS))

	blank_all(context, grid)
	put(grid, { y: 0, x: 0 }, shown === INTRO_LINE ? shown : `${shown}${CURSOR}`, paint(BODY))
}

// The flashes: every letter of the board white at the flash's level, black between flashes.
function arrive_flash(context: FluxContext, grid: Grid, at: number): void {
	const flash = ARRIVE_FLASHES.find(({ start, ticks }) => at >= start && at < start + ticks)

	if (!flash) {
		blank_all(context, grid)

		return
	}

	const style = paint(scaled(WHITE, flash.level))

	for (const row of grid) {
		for (const [x, cell] of row.entries()) row[x] = [cell[0], style]
	}
}

// 88 until the thaw, braking to the cruise through it (`arrive_speed`); `tick` is the opening's own.
function arrive_speed(tick: number): number {
	const share = Math.min(1, Math.max(0, (tick - ARRIVE_AT - THAW_AT) / ARRIVE_THAW))

	return TOP_SPEED + (cruise_of(tick) - TOP_SPEED) * share
}

// The arrival `lapse` into its tick: the braking speed and the gauge's steps go on between ticks.
function arrive_motion(lapse: number): Motion {
	return {
		t: undefined,
		t_lapse: lapse,
		speed_at: arrive_speed,
		range_at: (tick) => range_of(arrive_speed(tick)),
		gauge: { lapse },
		flux: undefined,
		lapse,
	}
}

// Every tick shows the arrival as before; between ticks its thaw and its braking go on to the next
// tick's.
function arrive(context: FluxContext, grid: Grid, state: ThemeState): void {
	const { tick } = state
	const motion = arrive_motion(lapse_of(state))
	const pace = THAW_TICKS / ARRIVE_THAW
	const since = (tick - ARRIVE_AT - THAW_AT) * pace

	draw_figure(context, grid, motion, tick)
	speed_line(context, grid, motion.speed_at(tick + motion.lapse), tick)
	thaw(context, grid, {
		since,
		rows: context.all_rows,
		x_end: context.layout.w,
		pace,
		lapse: motion.lapse,
	})
}

// Whether the opening at `tick` is in its arrival's thaw and braking, which move between ticks.
function is_arriving(tick: number): boolean {
	return tick - ARRIVE_AT >= THAW_AT
}

function opening_of(context: FluxContext): ThemePart {
	return {
		ticks: ARRIVE_AT + ARRIVE_TICKS,
		note: 'a cursor on an empty screen as the circuits switch on, the time-circuit keypad line types, holds, then the board arrives on the buun: three flashes, a thaw from ice, 88 braking',
		draw(grid, tick, state) {
			if (tick < ARRIVE_AT) intro_line(context, grid, tick + state.time - state.tick - INTRO_AT)
			else if (tick - ARRIVE_AT < THAW_AT) arrive_flash(context, grid, tick - ARRIVE_AT)
			else arrive(context, grid, state)
		},
		moving: (state) => is_arriving(state.tick),
		// Each of the line's letters lands on its own moment.
		next_change: (state) =>
			state.tick < INTRO_END ? step_after(state.time, KEYPAD_LETTER_MS) : Infinity,
	}
}

// The departure as the JUMP's state: a notice of DEPART_RUN ticks from tick 0, nothing else typed;
// at the ending's own tick and time, which its notice's ticks keep (`Channel.lapse`).
function departure_of(context: FluxContext, state: Pick<ThemeState, 'tick' | 'time'>): MotionState {
	const { notice, progress, row } = context.layout
	const leaving = [{ start: 0, text: '', ticks: DEPART_RUN }]
	const { tick, time } = state

	return {
		tick,
		time,
		notice: channel('notice', leaving, { span: notice, time }),
		progress: channel('progress', [], { span: progress, time }),
		row: channel('row', [], { span: row, time }),
	}
}

function depart_run(context: FluxContext, grid: Grid, motion: Motion, tick: number): void {
	const t = motion.t ?? 0

	draw_figure(context, grid, motion, tick)
	speed_line(context, grid, motion.speed_at(tick + motion.lapse), tick)
	draw_arcs(context, grid, { lane: undefined, t, tick })
	draw_bolts(context, grid, t, DEPART_RUN)
}

// The departure drawn at `state`, the ending's own tick and time.
function depart(context: FluxContext, grid: Grid, state: ThemeState): void {
	const motion = motion_of(departure_of(context, state))
	const t = motion.t ?? 0

	if (t < 0) {
		depart_run(context, grid, motion, state.tick)

		return
	}

	if (t >= DEPART_WASH_TICKS) blank_all(context, grid)
	burn_trails(context, grid, {
		t: trail_t(t, motion.t_lapse),
		tick: state.tick,
		pace: TRAIL_COLUMNS_PER_TICK,
	})
	if (t >= DEPART_WASH_TICKS) return
	wash(context, grid, tint_of(t))
	draw_figure(context, grid, motion, state.tick)
}

// Whether the departure `t` whole ticks from its flash moves between ticks: the run up's speed and
// flood, then the trails (the flood goes on over the flash).
function is_departing(context: FluxContext, t: number): boolean {
	return (t >= -DEPART_RUN && t < 0) || is_burning(context, t)
}

function ending_of(context: FluxContext): ThemePart {
	const trails_out = FIRE_TICKS + Math.ceil(context.layout.w / TRAIL_COLUMNS_PER_TICK)

	return {
		ticks: DEPART_RUN + Math.max(SOUND_TICKS, trails_out),
		note: 'new: the departure on the RE-ENTRY — a tick at speed with bolts, the flash on the crack, the wash to the dip, the board gone, twin fire trails burn out right to left',
		draw(grid, _tick, state) {
			depart(context, grid, state)
		},
		// The run up's speed and flood, then the trails, move between ticks.
		moving: (state) => is_departing(context, motion_of(departure_of(context, state)).t ?? 0),
	}
}

const run_board_theme_flux_parts = {
	ARRIVE_AT,
	DEPART_RUN,
	INTRO_AT,
	RE_ENTRY_AT_MS,
	INTRO_TICKS,
	ending_of,
	opening_of,
}

export { run_board_theme_flux_parts }
