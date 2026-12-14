import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import type { Box, Grid } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_codec_radar, type RadarView } from './run-board-theme-codec-radar'

// The codec theme's idle cardboard-box skit on the radar (wip/codec-scenes): the player's mark sits
// hidden in a box, a guard walks in beside it, a "?" pops over him, he stops and stares, a second
// "?", and he walks on out. Timed on https://youtu.be/UvWyeUJKFRE?t=11 (11.35-20.8 s); the "?" look
// on https://youtu.be/Ecbjqk5COY0?t=7 (7.52-8.8 s). The marks are the radar's own: a dot for the
// guard, a box glyph for the player.

const { BOLD, fg, put } = run_board_theme_host_grid
const { TRAIL, guard_at, view_of } = run_board_theme_codec_radar

const HALF = 2

// Ticks from the guard's first step: he walks in from the radar's right edge and stops
// (https://youtu.be/UvWyeUJKFRE?t=11, 11.35 → 13.0 s), stares (to 18.4 s) and walks out by the left
// edge (gone 20.8 s).
const WALK = { stop: 33, stare_end: 141, gone: 189 }

// Where he stops: two cells right of the box, on the row under it (added, unconfirmed: the original
// walks past the box in front of it).
const STOP_BACK = 2

// Each "?" over his head: its first tick and how many it lasts (https://youtu.be/UvWyeUJKFRE?t=11,
// 11.7-12.7 s and 14.2-15.1 s).
interface Query {
	from: number
	life: number
}

const QUERIES: ReadonlyArray<Query> = [
	{ from: 7, life: 20 },
	{ from: 57, life: 18 },
]

// The "?" grows in blue for three ticks, flashes white to its sixth, stays blue and squashes flat for
// its last two (https://youtu.be/Ecbjqk5COY0?t=7, 7.52, 7.68, 7.80 and 8.68 s, every frame read).
const QUERY = { grow: 3, white: 6, squash: 2 }
const QUERY_WHITE = '201;216;217'
const QUERY_BLUE = '72;148;188'

// The box's color: the frame is too dark to measure it (by eye, unconfirmed).
const CARDBOARD = '200;160;100'

// The point `share` of the way from `from` to `to`.
function between(from: number, to: number, share: number): number {
	return from + (to - from) * share
}

// The guard's column inside the radar `age` ticks into the skit, between cells while he walks.
function guard_x(iw: number, age: number): number {
	const stop = Math.floor(iw / HALF) + STOP_BACK

	if (age < WALK.stop) return between(iw, stop, age / WALK.stop)
	if (age < WALK.stare_end) return stop

	return between(stop, -1, (age - WALK.stare_end) / (WALK.gone - WALK.stare_end))
}

// Whether the guard is walking `age` ticks into the skit: he moves between ticks only then.
function is_walking(age: number): boolean {
	return age < WALK.stop || (age >= WALK.stare_end && age < WALK.gone)
}

function query_look(beat: number, life: number): [string, string] {
	const glyph = beat >= life - QUERY.squash ? '-' : '?'
	const color = beat >= QUERY.grow && beat < QUERY.white ? QUERY_WHITE : QUERY_BLUE

	return [glyph, `${fg(color)}${BOLD}`]
}

// The "?" showing over the guard at whole tick `beat_tick`, if any.
function query_at(beat_tick: number): [string, string] | undefined {
	const query = QUERIES.find(({ from, life }) => beat_tick >= from && beat_tick < from + life)

	return query ? query_look(beat_tick - query.from, query.life) : undefined
}

function draw_guard(view: RadarView, ix: number, age: number): void {
	const { box, grid, ih } = view
	const box_row = box.y + 1 + Math.floor(ih / HALF)
	const look = query_at(Math.floor(age))

	guard_at(view, { y: box_row + 1, ix, direction: -1 }, TRAIL.small)
	if (look) put(grid, { y: box_row, x: box.x + 1 + ix }, ...look)
}

// The skit `age` ticks in (time with its share of a tick), on the radar `box`: the box over the
// player's mark, and the guard while he is inside the radar.
function box_skit(grid: Grid, box: Box, age: number): void {
	if (age >= WALK.gone) return
	const view = view_of(grid, box, Math.floor(age))
	const ix = Math.round(guard_x(view.iw, age))
	const center = {
		y: box.y + 1 + Math.floor(view.ih / HALF),
		x: box.x + 1 + Math.floor(view.iw / HALF),
	}

	put(grid, center, '▣', `${fg(CARDBOARD)}${BOLD}`)
	if (ix >= 0 && ix < view.iw) draw_guard(view, ix, age)
}

const run_board_theme_codec_box = {
	WALK,
	box_skit,
	guard_x,
	is_walking,
	query_at,
}

export { run_board_theme_codec_box }
