import { run_board_theme_host_fonts } from '#scripts/run/board/theme/host/run-board-theme-host-fonts'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_hash } from '#scripts/run/board/theme/host/run-board-theme-host-hash'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { ThemeApi, ThemeState } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_nixie_data, type NixieDraw } from './run-board-theme-nixie-data'
import { run_board_theme_nixie_idle } from './run-board-theme-nixie-idle'

// STEINS;GATE's divergence meter (joshuafolkken/kit#8917), ported from the confirmed theme demo: in
// the panel, flush with the rules' right end, its tubes spin while an event types and lock one by
// one on the world line the event reached; idle, they breathe.

const { big_digit, big_width } = run_board_theme_host_fonts
const { BOLD, digit, fg, put, put_level } = run_board_theme_host_grid
const { hash } = run_board_theme_host_hash
const { LINGER, finished, read_time } = run_board_theme_host_state
const {
	ALPHA_LINES,
	BETA_LINES,
	BLINK,
	COLOR,
	FIRST_ALPHA,
	IDLE_AFTER,
	LOCK_STEP,
	METER_DIGITS,
	nth,
} = run_board_theme_nixie_data
const { is_swelling } = run_board_theme_nixie_idle

const METER_W = big_width(FIRST_ALPHA)
// `y` is an offset from the area's top (joshuafolkken/kit#8917; the demo's area_top was 4).
const METER = { y: 1, rows: 3, point_step: 2, tube_step: 4 }
const SALT = { spin: 21, flutter: 22, dim: 31 }
// Idle: the last tube flutters for four ticks in seventy; now and then a tube drops dim.
const FLUTTER = { every: 70, ticks: 4 }
const DIM_SHARE = 0.02
const WHITE_TICKS = 30
const BREATH = { low: 0.82, depth: 0.18, speed: 0.12 }
// The breathing amber's red, green and blue at full breath.
const AMBER = { r: 255, g: 150, b: 40 }
const AMBER_CHANNELS: ReadonlyArray<number> = [AMBER.r, AMBER.g, AMBER.b]
const HALF = 2
// A channel rounds to the next value half a step on.
const HALF_STEP = 0.5

// A breath fading across a tick: its value on the tick, on the next, and the share of the tick gone.
interface Fade {
	from: number
	to: number
	share: number
}

interface World {
	value: string
	field: string
}

interface Tube {
	ch: string
	is_spinning: boolean
}

// A NOTICE lands on a β world line; any other event on the next α one.
function world_of(state: ThemeState): World {
	if (state.latest === 'notice') {
		return { value: nth(BETA_LINES, finished(state.notice) - 1), field: 'β' }
	}

	return {
		value: nth(ALPHA_LINES, finished(state.progress) + finished(state.row)),
		field: 'α',
	}
}

function is_flutter(frame: NixieDraw, value: string, index: number): boolean {
	const { state, tick } = frame
	const is_last = index === value.length - 1

	return state.since >= IDLE_AFTER && is_last && tick % FLUTTER.every < FLUTTER.ticks
}

function nixie_char(frame: NixieDraw, value: string, index: number): Tube {
	const { state, tick } = frame
	const ch = value.charAt(index)

	if (ch === '.') return { ch, is_spinning: false }

	if (state.busy || state.since < LOCK_STEP * index) {
		return { ch: digit(hash(tick, index, SALT.spin)), is_spinning: true }
	}

	// Idle: the last tube flutters for a moment every few seconds.
	if (is_flutter(frame, value, index)) {
		return { ch: digit(hash(tick, index, SALT.flutter)), is_spinning: true }
	}

	return { ch, is_spinning: false }
}

function is_blink_lit(tick: number): boolean {
	return tick % BLINK.every < BLINK.lit
}

// A PROGRESS or ROW has just landed: the tubes pulse after the last one locks.
function is_landed(state: ThemeState): boolean {
	const landed = state.since - LOCK_STEP * METER_DIGITS
	const is_alpha = state.latest !== undefined && state.latest !== 'notice'

	return !state.busy && is_alpha && landed >= 0 && landed < LINGER
}

// A β reading has just locked: the tubes flash white.
function is_beta_flash(state: ThemeState, tick: number): boolean {
	return state.latest === 'notice' && state.since < WHITE_TICKS && is_blink_lit(tick)
}

function event_glow(state: ThemeState, tick: number): string | undefined {
	if (is_landed(state)) return is_blink_lit(tick) ? COLOR.landed : COLOR.amber
	if (is_beta_flash(state, tick)) return COLOR.white

	return undefined
}

// Tube `index`'s breath on the whole tick `tick`, `since` ticks after the last event: none until the
// board has been idle a while.
function breath_at(since: number, tick: number, index: number): number {
	if (since < IDLE_AFTER) return 1

	return BREATH.low + BREATH.depth * Math.sin(tick * BREATH.speed + index)
}

// The share of the tick gone by at `state` as a picture reads it (`read_time`); none on the tick.
function tick_share(state: ThemeState): number {
	if (state.time === state.tick) return 0

	return Math.min(1, read_time(state.time) - state.tick)
}

// Tube `index`'s breath at `state`: the whole tick's on each tick, fading linearly toward the next
// tick's between.
function breath_of(state: ThemeState, index: number): number {
	const from = breath_at(state.since, state.tick, index)
	const to = breath_at(state.since + 1, state.tick + 1, index)

	return from + (to - from) * tick_share(state)
}

function breath_color(state: ThemeState, index: number): string {
	const breath = breath_of(state, index)
	const channels = AMBER_CHANNELS.map((full) => String(Math.round(full * breath)))

	return channels.join(';')
}

// When channel `full` of a breath fading from `from` to `to` across the tick next rounds to another
// value, as the share of the tick; Infinity where it does not within the tick.
function channel_next(full: number, fade: Fade): number {
	const { from, to, share } = fade
	const now = full * (from + (to - from) * share)
	const edge = to > from ? Math.round(now) + HALF_STEP : Math.round(now) - HALF_STEP
	const at = (edge - full * from) / (full * (to - from))

	return at <= 1 ? at : Infinity
}

// When tube `index`'s breath next writes another color within the tick, in ticks as `state.time`;
// Infinity where it holds until the tick.
function breath_next(state: ThemeState, index: number): number {
	const from = breath_at(state.since, state.tick, index)
	const to = breath_at(state.since + 1, state.tick + 1, index)

	if (from === to) return Infinity
	const fade = { from, to, share: tick_share(state) }

	return state.tick + Math.min(...AMBER_CHANNELS.map((full) => channel_next(full, fade)))
}

// Idle, over the breath: the current along the rules arrives and the tubes swell; now and then a tube
// drops dim for two ticks.
function idle_over(frame: NixieDraw, index: number): string | undefined {
	const { state, tick } = frame

	if (is_swelling(state, tick, frame.api.layout.edge)) return COLOR.swell
	if (hash(Math.floor(tick / HALF), index, SALT.dim) < DIM_SHARE) return COLOR.dim

	return undefined
}

// A tube's glow over its breath for the whole tick: spinning, an event's, or idle's; none where it
// breathes.
function glow_over(frame: NixieDraw, is_spinning: boolean, index: number): string | undefined {
	if (is_spinning) return COLOR.spin

	return event_glow(frame.state, frame.tick) ?? idle_over(frame, index)
}

// Idle: each tube breathes.
function nixie_glow(frame: NixieDraw, is_spinning: boolean, index: number): string {
	return glow_over(frame, is_spinning, index) ?? breath_color(frame.state, index)
}

// When the meter's breath next writes another color (`ThemeModule.next_change`): the soonest of the
// tubes that breathe this tick; Infinity where none does.
function meter_next(api: ThemeApi, state: ThemeState): number {
	const frame = { api, grid: [], state, tick: state.tick }
	const { value } = world_of(state)
	let next = Infinity

	for (let index = 0; index < value.length; index++) {
		const { is_spinning } = nixie_char(frame, value, index)

		if (glow_over(frame, is_spinning, index) === undefined) {
			next = Math.min(next, breath_next(state, index))
		}
	}

	return next
}

function meter_label(frame: NixieDraw, world: World): void {
	const { grid, state, tick, api } = frame
	const is_shifting = state.busy || state.since < LOCK_STEP * world.value.length
	const label = is_shifting ? 'WORLD LINE SHIFTING…' : `${world.field} ATTRACTOR FIELD`
	const color = is_shifting && is_blink_lit(tick) ? COLOR.label : COLOR.amber

	put_level(grid, api.layout.level_spot, ` ${label}`, `${fg(color)}${BOLD}`)
}

// The meter's rows blanked from the cell before it, each cell keeping its style.
function meter_blank(frame: NixieDraw, x: number): void {
	const top = frame.api.layout.area_top + METER.y

	for (let row = 0; row < METER.rows; row++) {
		put(frame.grid, { y: top + row, x: x - 1 }, ' '.repeat(METER_W + 1))
	}
}

function divergence_meter(frame: NixieDraw): void {
	const { grid, api } = frame
	const world = world_of(frame.state)
	let x = api.layout.edge - METER_W

	meter_blank(frame, x)

	for (let index = 0; index < world.value.length; index++) {
		const { ch, is_spinning } = nixie_char(frame, world.value, index)
		const style = `${fg(nixie_glow(frame, is_spinning, index))}${BOLD}`

		big_digit(grid, { y: api.layout.area_top + METER.y, x }, ch, { style, ghost: fg(COLOR.ghost) })
		x += ch === '.' ? METER.point_step : METER.tube_step
	}

	meter_label(frame, world)
}

const run_board_theme_nixie_meter = {
	METER,
	METER_W,
	divergence_meter,
	meter_next,
	nixie_char,
	nixie_glow,
	world_of,
}

export { run_board_theme_nixie_meter }
