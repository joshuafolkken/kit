import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import type {
	Cell,
	Grid,
	Point,
	ThemePart,
	ThemeState,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { Codec } from './run-board-theme-codec-context'
import { run_board_theme_codec_over_title } from './run-board-theme-codec-over-title'
import { run_board_theme_codec_unit } from './run-board-theme-codec-unit'

// The codec theme's GAME OVER ending, read off Metal Gear Solid's game over (l-IY1zkMbXM 73.70-81.40 s,
// tick 0 = the whine's onset at 73.70 s): the picture darkens as a blue flare sweeps in, the flare
// runs left to right drawing GAME, then OVER, an underline sweeps under it, the menu comes up dim,
// CONTINUE brightens as the call goes on, the shot rings out, and the picture fades to black and holds.
// The title is the board's own letters, outlined in the logo's outline blue
// (`run-board-theme-codec-over-title.ts`), never the logo's typeface; its colors are the frames'
// (rgb). Light streaks run above, through and below the title around the flare, as the scene's lines
// do (74.00-75.80 s); `JOSH_BOARD_CODEC_STREAKS=foot` keeps the one streak under the flare.
// `JOSH_BOARD_CODEC_ENDING=signoff` keeps the previous ending (`run-board-theme-codec-ending.ts`)
// until the user accepts this one.

const { lettering } = run_board_theme_codec_over_title
const { code_points, dimmed, fg, mixed, put, set_cell } = run_board_theme_host_grid
const { MG_DIM } = run_board_theme_codec_unit

type Knot = readonly [number, number]

const ENDING_ENV = 'JOSH_BOARD_CODEC_ENDING'
const SIGN_OFF = 'signoff'
const STREAKS_ENV = 'JOSH_BOARD_CODEC_STREAKS'
const FOOT_ONLY = 'foot'

// The scene's moments in ticks from the whine: the picture darkening (73.90 s), the flare drawing
// from 74.00 s to 75.80 s, the underline's sweep to 76.00 s, the menu (76.20 s), CONTINUE brightening
// from 76.80 s to 77.81 s and dimming to the shot (78.59 s), the fade from 78.71 s to black at 80.71 s,
// the cut at 81.40 s.
const MG_OVER = {
	dark: 4,
	drawn: 6,
	line: 42,
	lined: 46,
	menu: 50,
	rise: 62,
	lit: 82,
	bang: 98,
	fade: 100,
	black: 140,
	ticks: 154,
}
const TITLE = 'GAME OVER'
// The menu sits this many rows under the title's foot.
const MENU = { left: 'CONTINUE', right: 'E X I T', below: 2 }
const INK = {
	outline: '43;140;175',
	bright: '105;161;182',
	stroke: '212;237;245',
	underline: '115;107;110',
	dim: '33;55;65',
	exit: '38;48;53',
	chosen: '32;123;155',
	black: '0;0;0',
}
// The cells behind the flare still lit by it.
const TRAIL = 6
const FLARE = '█'
const STREAK = '━'
const LINE = '─'
// How far a thin streak starts ahead of the flare, and how much its length flickers tick to tick.
const AHEAD = { gap: 2, flicker: 3, step: 2 }
const HALF = 2
const START: Knot = [0, 0]
const SHOT_LIGHT = 0.25
const LIFTED = 0.5
// CONTINUE's light: up to the call's peak, down to a quarter by the shot, a flash on it, then the fade.
const CHOSEN: ReadonlyArray<Knot> = [
	[MG_OVER.rise, 0],
	[MG_OVER.lit, 1],
	[MG_OVER.bang, SHOT_LIGHT],
	[MG_OVER.fade, 1],
]
// The title lifting a little as CONTINUE brightens (76.80-77.80 s).
const LIFT: ReadonlyArray<Knot> = [
	[MG_OVER.rise, 0],
	[MG_OVER.lit, LIFTED],
]
const FADE: ReadonlyArray<Knot> = [
	[MG_OVER.fade, 0],
	[MG_OVER.black, 1],
]

interface Title {
	at: Point
	w: number
	lines: ReadonlyArray<string>
	rows: number
}

// The value of `knots` at `time`: held before the first and after the last, straight between.
function along(knots: ReadonlyArray<Knot>, time: number): number {
	const next = knots.findIndex(([at]) => at > time)
	const [to_at, to] = knots.at(next) ?? START
	const [from_at, from] = knots.at(next - 1) ?? START

	if (next <= 0) return to

	return from + ((to - from) * (time - from_at)) / (to_at - from_at)
}

// A color of the scene at `time`: faded toward black as the picture fades.
function ink_at(color: string, time: number): string {
	return fg(mixed(color, INK.black, along(FADE, time)))
}

function title_of(codec: Codec): Title {
	const { w, h } = codec.layout
	const { lines, w: title_w } = lettering(TITLE, w)
	const top = Math.floor(h / HALF) - lines.length

	return {
		at: { y: top, x: Math.floor((w - title_w) / HALF) },
		w: title_w,
		lines,
		rows: lines.length,
	}
}

// The flare's column: across the title from the drawing's start to its end, then on past it, so the
// stroke's white behind it runs off the title's end.
function flare_x(place: Title, time: number): number {
	const share = (time - MG_OVER.drawn) / (MG_OVER.line - MG_OVER.drawn)

	return place.at.x + Math.floor(share * place.w)
}

// A drawn cell's color: the stroke's white just behind the flare, the outline blue past its trail.
function drawn_color(behind: number, time: number): string {
	const lifted = mixed(INK.outline, INK.bright, along(LIFT, time))

	return ink_at(mixed(INK.stroke, lifted, Math.min(1, behind / TRAIL)), time)
}

// One title line drawn up to the flare, blank past it.
function title_row(grid: Grid, place: Title, row: number, time: number): void {
	const flare_at = flare_x(place, time)
	const y = place.at.y + row
	const points = code_points(place.lines[row] ?? '')

	for (const [index, ch] of points.entries()) {
		const x = place.at.x + index
		const cell: Cell = x > flare_at ? [' ', ''] : [ch, drawn_color(flare_at - x, time)]

		set_cell(grid, { y, x }, cell)
	}
}

function is_foot_only(): boolean {
	return process.env[STREAKS_ENV] === FOOT_ONLY
}

// The thin streaks off the flare: one running ahead of it above the title, a short one ahead through
// its middle, one trailing it below; their length flickers from tick to tick.
function thin_streaks(grid: Grid, place: Title, state: ThemeState): void {
	const x = flare_x(place, state.time)
	const ahead = TRAIL + (state.tick % AHEAD.flicker) * AHEAD.step
	const tail = Math.max(0, Math.min(ahead, x - TRAIL - place.at.x))
	const style = ink_at(INK.bright, state.time)
	const middle = place.at.y + Math.floor(place.rows / HALF)

	put(grid, { y: place.at.y - 1, x: x + AHEAD.gap }, LINE.repeat(ahead), style)
	put(grid, { y: middle, x: x + AHEAD.gap }, LINE.repeat(TRAIL), style)
	put(grid, { y: place.at.y + place.rows + 1, x: x - TRAIL - tail }, LINE.repeat(tail), style)
}

// The flare's column of light, a row past the title each way with the thin streaks, and its streak
// along the title's foot, while it draws.
function draw_flare(grid: Grid, place: Title, state: ThemeState): void {
	const x = flare_x(place, state.time)
	const style = ink_at(INK.stroke, state.time)
	const reach = is_foot_only() ? 0 : 1
	const from = Math.max(place.at.x, x - TRAIL)

	for (let row = -reach; row < place.rows + reach; row += 1) {
		set_cell(grid, { y: place.at.y + row, x }, [FLARE, style])
	}

	put(grid, { y: place.at.y + place.rows, x: from }, STREAK.repeat(x - from), style)
	if (reach > 0) thin_streaks(grid, place, state)
}

// The title drawn up to the flare, the flare on it while it runs.
function draw_title(grid: Grid, place: Title, state: ThemeState): void {
	for (let row = 0; row < place.rows; row += 1) title_row(grid, place, row, state.time)
	if (state.time < MG_OVER.line) draw_flare(grid, place, state)
}

// The underline sweeping in under the title, left to right.
function underline(grid: Grid, place: Title, time: number): void {
	const share = Math.min(1, (time - MG_OVER.line) / (MG_OVER.lined - MG_OVER.line))
	const cells = Math.ceil(share * place.w)
	const at = { y: place.at.y + place.rows, x: place.at.x }

	put(grid, at, LINE.repeat(cells), ink_at(INK.underline, time))
}

// CONTINUE under the title's left half, E X I T under its right; CONTINUE lit as it is chosen.
function menu(grid: Grid, place: Title, time: number): void {
	const half = Math.floor(place.w / HALF)
	const y = place.at.y + place.rows + MENU.below
	const lit = mixed(INK.dim, INK.chosen, along(CHOSEN, time))
	const left_x = place.at.x + Math.floor((half - MENU.left.length) / HALF)
	const right_x = place.at.x + half + Math.floor((half - MENU.right.length) / HALF)

	put(grid, { y, x: left_x }, MENU.left, ink_at(lit, time))
	put(grid, { y, x: right_x }, MENU.right, ink_at(INK.exit, time))
}

// The title, the underline and the menu as far as the scene has drawn them at `state.time`.
function game_over(codec: Codec, grid: Grid, state: ThemeState): void {
	const place = title_of(codec)
	const { time } = state

	draw_title(grid, place, state)
	if (time >= MG_OVER.line) underline(grid, place, time)
	if (time >= MG_OVER.menu) menu(grid, place, time)
}

function over_draw(codec: Codec, grid: Grid, state: ThemeState): void {
	const { tick } = state

	if (tick < MG_OVER.dark) return

	if (tick < MG_OVER.drawn) {
		dimmed(grid, MG_DIM)

		return
	}

	codec.api.blank_screen(grid)
	if (tick < MG_OVER.black) game_over(codec, grid, state)
}

// The ending's ticks that move on between ticks: the flare and the underline, CONTINUE's light and
// the fade.
function is_over_moving(state: ThemeState): boolean {
	const { tick } = state

	return (
		(tick >= MG_OVER.drawn && tick < MG_OVER.lined) ||
		(tick >= MG_OVER.rise && tick < MG_OVER.black)
	)
}

function over_of(codec: Codec): ThemePart {
	return {
		ticks: MG_OVER.ticks,
		note: 'game over: a blue flare draws GAME OVER over the darkened board, CONTINUE lights, a shot, the picture fades to black',
		draw: (grid, _tick, state) => {
			over_draw(codec, grid, state)
		},
		moving: is_over_moving,
	}
}

// Whether the board plays the previous ending, the codec signing off, instead of the game over.
function is_sign_off(): boolean {
	return process.env[ENDING_ENV] === SIGN_OFF
}

const run_board_theme_codec_over = { MG_OVER, along, is_sign_off, over_of }

export { run_board_theme_codec_over }
