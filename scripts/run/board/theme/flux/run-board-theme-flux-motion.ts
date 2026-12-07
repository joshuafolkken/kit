import { run_board_sound_flux_k7u } from '#scripts/run/board/sound/run-board-sound-flux-k7u'
import { run_board_sound_flux_lines } from '#scripts/run/board/sound/run-board-sound-flux-lines'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { Channel, ThemeState } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { FluxJump } from './run-board-theme-flux-capacitor'
import { run_board_theme_flux_gauge, type GaugeLook } from './run-board-theme-flux-gauge'

// The BTTF theme's motion (joshuafolkken/kit#8917, run-board-jump.ts): the speed and the gauge's range
// at any tick — the cruise swaying, PROGRESS and ROW climbing and falling back, the NOTICE's JUMP to 88
// and its thaw. Ported from the confirmed theme demo's `fixed-v21-theme-bttf.mjs`.

const { range_of } = run_board_theme_flux_gauge
const { BANG_MS, FLASH_MS, JUMP_MS, SECOND_FLASH_MS, ZAP_MS } = run_board_sound_flux_k7u
const { TICK_MS } = run_board_theme_host_state

const TOP_SPEED = 88
// The NOTICE's whole run-up as the pass's sound has it (`ThemeModule.peak_ticks`): the speed reaches 88
// on the jump at the sound's own moment.
const JUMP_TICKS = Math.round(JUMP_MS / TICK_MS)
// The run-up's flashes, ticks from the jump, each on its sound: the first flash, the second as the
// high line cuts, the zap; each a short blue-white wash.
const RUN_FLASHES = [FLASH_MS, SECOND_FLASH_MS, ZAP_MS].map((ms) =>
	Math.round((ms - JUMP_MS) / TICK_MS),
)
const RUN_FLASH_TICKS = 3
// The NOTICE's whole length (`ThemeModule.lasts`): it ends with the pass's tail, its last sound.
const NOTICE_TICKS = Math.ceil(run_board_sound_flux_lines.TAIL_END_MS / TICK_MS)
// The arcs crackle from the pass's zap to the jump.
const LEAD_TICKS = Math.round((JUMP_MS - ZAP_MS) / TICK_MS)
const LEAD_SHARE = 3
// The speed is pinned at 88 this many ticks before the jump (the user's timing, 2026-12-07), a little
// ahead of the zap; the panel gauge's red lamp and the rules' light with it.
const PIN_TICKS = 45
// The flash washes the screen through the jump's three bangs.
const WASH_TICKS = Math.ceil(((BANG_MS.at(-1) ?? JUMP_MS) - JUMP_MS) / TICK_MS)
const THAW_TICKS = 45
const ORANGE_TICKS = 2
const STAGE_SECOND = 0.22
const STAGE_THIRD = 0.42
const LAST_STAGE = 0.6
const STAGES = [0, STAGE_SECOND, STAGE_THIRD, LAST_STAGE]
const CLIMB_POWER = 2
const CRUISE = 28
const SWAY = 5
const SWAY_TICKS = 9
const HALF = 2
const TENTHS = 10

// The smaller events' own climbs: PROGRESS to just over the first range, ROW to the third.
// PROGRESS plays what ROW played in v14 (to 72, the third range); ROW climbs to the fourth range.
const PROGRESS_TOP = 72
const PROGRESS_FALL = 20
const PROGRESS_CLIMB = 25
const ROW_TOP = 82
const ROW_CLIMB = 40
const ROW_FALL = 24
const ROW_CEILING = 87

// What the motion reads of the state: the three channels at a tick, and the moment in it (the tick's own
// start without one).
type MotionState = Pick<ThemeState, 'notice' | 'progress' | 'row' | 'tick'> &
	Partial<Pick<ThemeState, 'time'>>

// The speed and the gauge's range at any tick; `t` counts the whole ticks from the jump, on the
// notice's own ticks (undefined with no notice), `t_lapse` the share of its current one gone by, which
// the jump's flood, run up, thaw and trails read between them. `lapse`: the share of the run's tick
// gone by, the speed and the gauge's steps read between ticks (0 on the tick, and always while
// smoothness is off).
interface Motion {
	t: number | undefined
	t_lapse: number
	speed_at: (tick: number) => number
	range_at: (tick: number) => number
	gauge: GaugeLook
	flux: FluxJump | undefined
	lapse: number
}

interface Span {
	typing: number
	rise: number
	fall: number
}

function cruise_of(tick: number): number {
	return CRUISE + SWAY * Math.sin(tick / SWAY_TICKS)
}

function lead_of(letters: number): number {
	return Math.min(LEAD_TICKS, Math.floor(letters / LEAD_SHARE))
}

// The climb to 88, up to the pin.
function run_of(letters: number): number {
	return Math.max(1, letters - Math.min(PIN_TICKS, Math.floor(letters / LEAD_SHARE)))
}

function jump_speed(t: number, letters: number, cruise: number): number | undefined {
	if (t < -letters || t >= WASH_TICKS + THAW_TICKS) return undefined

	if (t >= WASH_TICKS) {
		return TOP_SPEED + (cruise - TOP_SPEED) * Math.min(1, (t - WASH_TICKS) / THAW_TICKS)
	}

	// 88 at the pin, just before the zap where the pass's engine tops out, held to the jump.
	const share = Math.min(1, (t + letters) / run_of(letters))

	return t < 0 ? cruise + (TOP_SPEED - cruise) * share ** CLIMB_POWER : TOP_SPEED
}

function stage_of(t: number, letters: number): number | undefined {
	if (t < -letters || t >= 0) return undefined
	const share = (t + letters) / run_of(letters)

	return STAGES.findLastIndex((stage) => share >= stage) + 1
}

// The panel gauge's climb from the last stage's first tick: its red lamp lights as the speed reaches 88.
function climb_of(letters: number): number {
	const run = run_of(letters)

	return run - Math.ceil(run * LAST_STAGE)
}

// The speed as a readout shows it, to a tenth: cut, not rounded, so it reads 88.0 only at 88.
function readout_of(speed: number): string {
	return (Math.floor(Math.min(TOP_SPEED, speed) * TENTHS) / TENTHS).toFixed(1)
}

function flood_of(t: number, letters: number): number | undefined {
	const lead = lead_of(letters)

	return t >= -lead && t < WASH_TICKS ? t + lead : undefined
}

function is_orange(t: number, letters: number): boolean {
	const lead = lead_of(letters)

	return t >= -lead - ORANGE_TICKS && t < -lead
}

// `age` is the ticks since the line started typing (the demo's `u`).
function eased(base: number, top: number, age: number, span: Span): number | undefined {
	if (age < 0) return undefined
	if (age < span.typing) return base + (top - base) * Math.min(1, (age + 1) / span.rise)
	if (age - span.typing < span.fall) return top + (base - top) * ((age - span.typing) / span.fall)

	return undefined
}

// The ticks from the jump at `tick`, from the notice's start and length alone.
function t_at(notice: Channel, tick: number): number | undefined {
	return notice.index >= 0 ? tick - notice.start - notice.total : undefined
}

function typed_speed(progress: Channel, base: number, tick: number): number | undefined {
	if (progress.index < 0) return undefined
	const span = { typing: progress.total, rise: PROGRESS_CLIMB, fall: PROGRESS_FALL }

	return eased(base, PROGRESS_TOP + (base - CRUISE) / HALF, tick - progress.start, span)
}

function lane_speed(row: Channel, base: number, tick: number): number | undefined {
	if (row.index < 0) return undefined
	const span = { typing: row.total, rise: ROW_CLIMB, fall: ROW_FALL }

	return eased(
		base,
		Math.min(ROW_CEILING, ROW_TOP + (base - CRUISE) / HALF),
		tick - row.start,
		span,
	)
}

// The speed at any tick, from the channels' starts and lengths alone, so the gauge can look back
// over past ticks as the demo's `change_before` does.
function speed_at(state: MotionState, tick: number): number {
	const base = cruise_of(tick)
	const t = t_at(state.notice, tick)
	const jump = t === undefined ? undefined : jump_speed(t, state.notice.total, base)

	if (jump !== undefined) return jump
	const typed = typed_speed(state.progress, base, tick) ?? 0

	return Math.max(base, typed, lane_speed(state.row, base, tick) ?? 0)
}

function range_at(state: MotionState, tick: number): number {
	const t = t_at(state.notice, tick)
	const stage = t === undefined ? undefined : stage_of(t, state.notice.total)

	return stage ?? range_of(speed_at(state, tick))
}

function is_jump(t: number | undefined, letters: number): t is number {
	return t !== undefined && t >= -letters && t < WASH_TICKS + THAW_TICKS
}

// The jump's looks `t` whole ticks after it: the gauge's climb goes on between the run's ticks, `lapse`
// into the run's tick, the flood between the jump's own, `t_lapse` into it.
function jump_looks(
	t: number,
	letters: number,
	lapse: number,
	t_lapse: number,
): Pick<Motion, 'flux' | 'gauge'> {
	const flood = flood_of(t, letters)

	return {
		gauge: { climb: climb_of(letters), is_flooded: flood !== undefined, lapse },
		flux: {
			flood: flood === undefined ? undefined : flood + t_lapse,
			is_orange: is_orange(t, letters),
		},
	}
}

// The share of the tick gone by at `state`: 0 on the tick, and always while smoothness is off.
function lapse_of(state: MotionState): number {
	return (state.time ?? state.tick) - state.tick
}

// Out of the jump the speed and the gauge's steps still go on between ticks.
function still_looks(lapse: number): Pick<Motion, 'flux' | 'gauge' | 'lapse'> {
	return { gauge: { lapse }, flux: undefined, lapse }
}

// The whole ticks from the jump, counted from the notice's own start.
function jump_t(notice: Channel): number | undefined {
	return notice.index >= 0 ? notice.age - notice.total : undefined
}

function motion_of(state: MotionState): Motion {
	const { notice } = state
	const t = jump_t(notice)
	const letters = notice.total
	const lapse = lapse_of(state)
	const looks = is_jump(t, letters)
		? { ...jump_looks(t, letters, lapse, notice.lapse), lapse }
		: still_looks(lapse)

	return {
		t,
		t_lapse: notice.lapse,
		speed_at: (tick) => speed_at(state, tick),
		range_at: (tick) => range_at(state, tick),
		...looks,
	}
}

const run_board_theme_flux_motion = {
	JUMP_TICKS,
	LEAD_TICKS,
	NOTICE_TICKS,
	PROGRESS_FALL,
	ROW_FALL,
	RUN_FLASHES,
	RUN_FLASH_TICKS,
	THAW_TICKS,
	TOP_SPEED,
	WASH_TICKS,
	cruise_of,
	eased,
	jump_speed,
	lapse_of,
	motion_of,
	readout_of,
	stage_of,
}

export { run_board_theme_flux_motion }
export type { Motion, MotionState }
