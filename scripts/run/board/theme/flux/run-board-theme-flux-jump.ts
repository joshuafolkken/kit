import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	Cell,
	Grid,
	Point,
	ThemeState,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_flux_clocks } from './run-board-theme-flux-clocks'
import type { FluxContext, Moment } from './run-board-theme-flux-context'
import { run_board_theme_flux_data, type Rgb } from './run-board-theme-flux-data'
import { run_board_theme_flux_display } from './run-board-theme-flux-display'
import { run_board_theme_flux_figure } from './run-board-theme-flux-figure'
import { run_board_theme_flux_motion } from './run-board-theme-flux-motion'
import { run_board_theme_flux_paint } from './run-board-theme-flux-paint'
import { run_board_theme_flux_run } from './run-board-theme-flux-run'

// The BTTF theme's JUMP (joshuafolkken/kit#8917): the run up, then at the peak the screen washes
// blue-white to white, fire trails burn along the two gaps and the board thaws back from ice. Ported
// from the confirmed theme demo's `fixed-v21-theme-bttf.mjs`.

const { ROLL_AT } = run_board_theme_flux_clocks
const { FIRE, FLASH_BACK, ICE, TINTS, WHITE } = run_board_theme_flux_data
const { AREA_UNTIL, is_revealing } = run_board_theme_flux_display
const { draw_figure } = run_board_theme_flux_figure
const { RUN_FLASHES, RUN_FLASH_TICKS, THAW_TICKS, WASH_TICKS, motion_of } =
	run_board_theme_flux_motion
const { between, is_blank, look_of, mix, noise, paint, recolor, scaled } =
	run_board_theme_flux_paint
const { draw_arcs, draw_bolts, lane_of, lane_share, whiten_lane } = run_board_theme_flux_run
const { cell_at, code_points, set_cell } = run_board_theme_host_grid
const { NOTICE_END, active } = run_board_theme_host_state

const TINT_TICKS = 2
const TINT_SHARE = 0.6
const FLASH_SHARE = 0.9
const WHITE_FROM = 0.8
const WASH_GROUND = 0.4
const FIRE_TICKS = 58
const HEAD_TICKS = 1.5
const FLAMES = code_points('▁▂▃▄▅▆▇█')
const FULL = '█'
// The NOTICE's and the ENDING's trails run twice the demo's pace of 13 (a kit-only touch over the demo,
// joshuafolkken/kit#8917); both events keep their length and hold the burnt-out picture after.
const TRAIL_COLUMNS_PER_TICK = 26
const FLAME_BASE = 0.45
const FLAME_SEED = 0.55
const FLAME_LIGHT = 0.9
const FLAME_SEED_LIGHT = 0.1
const HEAD_GROUND = 0.9
const FLAME_GROUND = 0.42
const TRAIL_SALT = 300
// Every cell goes from ice white to its own color, each at its own moment, the top rows first; in
// quarter steps, and blank cells left alone, so a frame writes few cells.
const THAW_STEPS = 4
const THAW_SPREAD = 18
const THAW_SPAN = 14
const AREA_THAW = 20

// A wash: the color every cell's letters go most of the way to, and how far.
interface Tint {
	color: Rgb
	share: number
}

// Where a thaw runs: its rows, the columns before `x_end`, and the ticks since it began at the frame's
// tick; between ticks it goes on by `pace` of them a tick, `lapse` of the tick gone by (none: still).
interface Thaw {
	since: number
	rows: Array<number>
	x_end: number
	pace?: number
	lapse?: number
}

// The flash's wash at `t` ticks after the jump: the tints in turn, then the blue-white.
function tint_of(t: number): Tint {
	const tint = TINTS[Math.floor(t / TINT_TICKS)]

	return tint ? { color: tint, share: TINT_SHARE } : { color: FLASH_BACK, share: FLASH_SHARE }
}

// A washed cell's style: its letters most of the way to `to`, its ground its own or `ground`.
type Washed = (style: string) => string

// The style `tint` washes each style to, for one wash: each style worked out once a call (a board has
// a few hundred over its ten thousand cells), nothing kept past the call.
function washed_of(tint: Tint): Washed {
	const { color, share } = tint
	const to = share > WHITE_FROM ? WHITE : color
	const ground = scaled(color, WASH_GROUND)
	const kept = new Map<string, string>()

	return function washed(style: string): string {
		const known = kept.get(style)

		if (known !== undefined) return known
		const look = look_of(style)
		const next = paint(mix(look.f, to, share), look.b ?? ground)

		kept.set(style, next)

		return next
	}
}

function wash_row(row: Array<Cell>, width: number, washed: Washed): void {
	for (let x = 0; x < width; x++) {
		const cell = row[x]

		if (cell) row[x] = [cell[0], washed(cell[1])]
	}
}

// Every cell's letters go most of the way to `color`, on a darker ground of it.
function wash(context: FluxContext, grid: Grid, tint: Tint, rows = context.all_rows): void {
	const washed = washed_of(tint)

	for (const y of rows) {
		const row = grid[y]

		if (row) wash_row(row, context.layout.w, washed)
	}
}

function fire_of(age: number): Rgb | undefined {
	return FIRE.find(({ limit }) => age < limit)?.color
}

// One flame of a trail `age` ticks old: a white-hot head, then a flame leaping to its own height.
function flame_of(age: number, seed: number): Cell | undefined {
	const fire = fire_of(age)

	if (!fire || age < 0) return undefined
	if (age < HEAD_TICKS) return [FULL, paint(WHITE, scaled(fire, HEAD_GROUND))]
	const life = 1 - age / FIRE_TICKS
	const height = Math.max(1, Math.round(life * FLAMES.length * (FLAME_BASE + seed * FLAME_SEED)))
	const color = scaled(fire, FLAME_LIGHT + seed * FLAME_SEED_LIGHT)

	return [FLAMES[height - 1] ?? FULL, paint(color, scaled(fire, FLAME_GROUND * life))]
}

// A trail's burn: the ticks since it lit, the frame's tick, and the columns its head runs a tick.
interface Burn {
	t: number
	tick: number
	pace: number
}

// A row of trail, its head lit at the board's last column and running to its first (the user's
// direction, 2026-12-07): each column's flame is as old as the head's time since it passed there.
function burn_row(context: FluxContext, grid: Grid, y: number, run: Burn): void {
	const last = context.layout.w - 1

	for (let x = 0; x <= last; x++) {
		const seed = noise(run.tick, x, y + TRAIL_SALT)
		const flame = flame_of(run.t - (last - x) / run.pace, seed)

		if (flame) set_cell(grid, { y, x }, flame)
	}
}

function burn_trails(context: FluxContext, grid: Grid, run: Burn): void {
	for (const y of context.trail_rows) burn_row(context, grid, y, run)
}

// Whether a trail `t` whole ticks after it lit still burns: from its lighting until the flame its head
// lit at the board's last column is out.
function is_burning(context: FluxContext, t: number): boolean {
	return t >= 0 && t < context.layout.w / TRAIL_COLUMNS_PER_TICK + FIRE_TICKS
}

// A trail's time `t` whole ticks after it lit, with `t_lapse` of the jump's own tick gone by
// (`Motion.t_lapse`): the head runs and the flames burn down on every frame. Their flicker keeps the
// run's tick's seed.
function trail_t(t: number, t_lapse: number): number {
	return t + t_lapse
}

// Whether the area thaws back from ice `t` whole ticks after the jump, once its display has gone.
function is_area_thawing(t: number): boolean {
	return t >= AREA_UNTIL && t < AREA_UNTIL + AREA_THAW
}

function stepped(share: number): number {
	return Math.round(Math.min(1, Math.max(0, share)) * THAW_STEPS) / THAW_STEPS
}

// A cell `lag` ticks behind, `since` ticks into the thaw: thawed in quarters, whole once it is over.
function thawed(since: number, lag: number): number {
	if (since >= THAW_TICKS) return 1

	return stepped((since - lag) / THAW_SPAN)
}

// Every tick shows a cell's quarter as before; between ticks it goes on to the next tick's.
function thaw_cell(context: FluxContext, grid: Grid, at: Point, place: Thaw): void {
	const { x, y } = at
	const { since, pace = 1, lapse = 0 } = place

	if (is_blank(cell_at(grid, y, x))) return
	const lag = noise(x, y) * THAW_SPREAD + y * context.row_lag
	const share = between(thawed(since, lag), thawed(since + pace, lag), lapse)

	if (share < 1) recolor(grid, at, (look) => ({ f: mix(ICE, look.f, share), b: look.b }))
}

function thaw(context: FluxContext, grid: Grid, place: Thaw): void {
	if (place.since >= THAW_TICKS) return

	for (const y of place.rows) {
		for (let x = 0; x < place.x_end; x++) thaw_cell(context, grid, { x, y }, place)
	}
}

// The board thaws back from ice white as on arrival, then the area once its display has gone, faster.
function thaw_back(context: FluxContext, grid: Grid, t: number, lapse: number): void {
	const { all_rows, area_right, area_rows, layout } = context
	const pace = THAW_TICKS / AREA_THAW

	if (t >= WASH_TICKS) {
		thaw(context, grid, { since: t - WASH_TICKS, rows: all_rows, x_end: layout.w, lapse })
	}

	if (!is_area_thawing(t)) return
	thaw(context, grid, {
		since: (t - AREA_UNTIL) * pace,
		rows: area_rows,
		x_end: area_right,
		pace,
		lapse,
	})
}

// After the flash: the board thaws back, the trails burn, the clocks roll; the wash lies over all of
// it for the flash's ticks.
function after_jump(context: FluxContext, grid: Grid, moment: Moment, t: number): void {
	const { motion, tick } = moment

	thaw_back(context, grid, t, motion.t_lapse)
	burn_trails(context, grid, {
		t: trail_t(t, motion.t_lapse),
		tick,
		pace: TRAIL_COLUMNS_PER_TICK,
	})
	if (t < ROLL_AT + 1) wash(context, grid, tint_of(t))
}

// Whether the run-up at `t` is on one of its sound's flashes (`RUN_FLASHES`).
function is_run_flash(t: number): boolean {
	return RUN_FLASHES.some((at) => t >= at && t < at + RUN_FLASH_TICKS)
}

function run_up(context: FluxContext, grid: Grid, moment: Moment, t: number): void {
	const { state, tick } = moment
	const letters = state.notice.total
	const lane = lane_of(context, state)
	const share = between(lane_share(t, letters), lane_share(t + 1, letters), moment.motion.t_lapse)

	whiten_lane(context, grid, lane, share)
	draw_arcs(context, grid, { lane, t, tick })
	// The board flashes blue-white on each flash the pass's sound has before the jump.
	if (is_run_flash(t)) wash(context, grid, { color: FLASH_BACK, share: FLASH_SHARE })
}

// The ticks from the jump while the NOTICE's effect plays from the start of its run, or undefined.
function jump_t(moment: Moment): number | undefined {
	const { state, motion } = moment
	const { t } = motion

	if (t === undefined || t < -state.notice.total || !active(state.notice, NOTICE_END)) {
		return undefined
	}

	return t
}

function draw_jump(context: FluxContext, grid: Grid, moment: Moment): void {
	const { state, motion, tick } = moment
	const t = jump_t(moment)

	if (t === undefined) return
	if (t < 0) run_up(context, grid, moment, t)
	else after_jump(context, grid, moment, t)
	// Through the flood the capacitor and the lamps keep their own light over the wash.
	if (motion.flux?.flood !== undefined) draw_figure(context, grid, motion, tick)
	draw_bolts(context, grid, t, state.notice.total)
}

// Whether the NOTICE's jump drawn at `state` moves between ticks: the area's display comes in, the jump
// plays (the run up, the speed, the flood, the thaw), its trails burn, then the area thaws.
function is_jump_moving(context: FluxContext, state: ThemeState): boolean {
	const motion = motion_of(state)
	const t = jump_t({ state, motion, tick: state.tick })

	if (is_revealing(context, motion.t)) return true
	if (t === undefined) return false

	return motion.flux !== undefined || is_burning(context, t) || is_area_thawing(t)
}

const run_board_theme_flux_jump = {
	FIRE_TICKS,
	TRAIL_COLUMNS_PER_TICK,
	burn_trails,
	draw_jump,
	flame_of,
	is_burning,
	is_jump_moving,
	stepped,
	thaw,
	tint_of,
	trail_t,
	wash,
}

export { run_board_theme_flux_jump }
export type { Tint }
