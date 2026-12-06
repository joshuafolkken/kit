import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { Cell, Grid, ThemeLayout, ThemePart, ThemeState } from './run-board-theme-host-types'

// The TERMINATOR theme's own opening: the machine's reboot (Terminator 2, YouTube D8kezWRetKA from
// 6.98, read frame by frame on the 1080p section; the film times named below count from the cut at
// 7.00). Static with tear bands, a rainbow burst, then the red vision whole at once — on the board, the
// board's own content under the theme's red vision (`run-board-theme-skynet-vision.ts`) — a pale
// square waiting near the bottom through glitch bursts, a translucent orange panel, REROUTE typed and
// ALTERNATE POWER after it, and a hard cut to the board. A film time t falls on tick floor(t × 20).
// The shared picture tube (`tube_on`) stays beside it.

const { BOLD, bg, fg, put, restyle } = run_board_theme_host_grid
const { letters_at, typing_ticks } = run_board_theme_host_state

// The ticks the reboot's actions start on: the vision whole (0.30), the waiting square off (0.40-0.50
// and 0.78), the panel fading in (2.12, whole from the next tick), REROUTE typing (2.20), ALTERNATE
// POWER replacing it (2.92), the cut (5.50).
const BOOT = { vision: 6, panel: 42, first: 44, second: 58, cut: 110 }
const FLICKER_OFF = { first: 8, second: 9, third: 15 }
// The glitch frames' ticks: the rainbow (0.26), blue-cyan-yellow-green (0.54), green and orange tears
// (1.40), dark blue between red strips (1.45-1.50), the green-yellow smear (1.62-1.70), blue and red
// (1.72), dark-blue bands (1.76-1.84), the orange smear (1.88); clean from 1.92.
const GLITCH_AT = {
	rainbow: 5,
	cyan: 10,
	tears: 28,
	strips: 29,
	smear: 32,
	smear_on: 33,
	blue_red: 34,
	band: 35,
	band_on: 36,
	orange: 37,
}
// Film words (D8kezWRetKA 9.20 and 9.92). REROUTE's glyphs 3-4 are smeared in every frame read; the
// 1080p frame at 9.60 reads them O and U.
const WORDS = { first: 'REROUTE', second: 'ALTERNATE POWER' }
// Places as shares of the picture: the words' row and starts, the panel's sides.
const PLACE = {
	row: 0.93,
	first: 0.32,
	second: 0.26,
	left: 0.15,
	right: 0.83,
	top: 0.11,
	bottom: 0.84,
}
// REROUTE's square flickers irregularly, about every third tick: lit ticks of an eight-tick round
// (value chosen; the film's own pattern is too irregular to read one).
const FLICKER = [1, 1, 0, 1, 1, 1, 0, 0]

const DARK_BLUE = '16;23;103'
const TEAR = '170;180;235'
const LINE = '210;225;90'
const RED = '210;44;40'
const GREEN = '60;200;90'
const ORANGE = '237;84;39'
const BLUE = '40;60;200'
const CYAN = '60;210;230'
const YELLOW_GREEN = '170;220;60'
const YELLOW = '230;220;70'
const VIOLET = '140;60;200'
const RAINBOW = [RED, ORANGE, YELLOW, GREEN, CYAN, BLUE, VIOLET]
const STRIPS = [RED, DARK_BLUE, DARK_BLUE, DARK_BLUE, DARK_BLUE, DARK_BLUE, RED]
const CURSOR = `${fg('158;232;250')}${BOLD}`
const PANEL_INK = fg('255;214;190')
const PANEL_HALF = '181;45;25'
// Tear bands: every fifth row from a start that moves down three rows a tick, through tick 2.
const TEARS = { every: 5, step: 3, last: 2, line_from: 2 }
// The diagonal smear: a stripe `width` wide in a round of `round` cells, two rows a column.
const SMEAR = { round: 12, width: 4, slope: 2, step: 4 }
const HALF = 2
const THIRDS = 3
const QUARTERS = 4

type Glitch = (grid: Grid, layout: ThemeLayout, tick: number) => void

// Every cell blank in its band's color: `colors` split the screen's height evenly, top to bottom.
function bands(grid: Grid, layout: ThemeLayout, colors: ReadonlyArray<string>): void {
	for (const [y, row] of grid.entries()) {
		const cell: Cell = [' ', bg(colors[Math.floor((y * colors.length) / layout.h)] ?? DARK_BLUE)]

		grid[y] = row.map(() => cell)
	}
}

function is_tear(y: number, tick: number): boolean {
	return tick <= TEARS.last && (y + tick * TEARS.step) % TEARS.every === 0
}

// The first ticks: dark-blue static, bright tear bands moving down through tick 2, a thin
// green-yellow line across the middle from tick 2.
function static_frame(grid: Grid, layout: ThemeLayout, tick: number): void {
	bands(grid, layout, [DARK_BLUE])
	restyle(
		grid,
		(_, __, y) => is_tear(y, tick),
		() => bg(TEAR),
	)
	if (tick < TEARS.line_from) return
	put(grid, { y: Math.floor(layout.h / HALF), x: 0 }, '─'.repeat(layout.w), fg(LINE))
}

// Tears over the board: every other row lit green or orange, the board's letters kept.
function tears(grid: Grid, _layout: ThemeLayout, tick: number): void {
	restyle(
		grid,
		(_, __, y) => (y + tick) % HALF === 0,
		(_, y) => bg((y + tick) % QUARTERS === 0 ? GREEN : ORANGE),
	)
}

function stripe_of(x: number, y: number, tick: number): number {
	return (x + y * SMEAR.slope + tick * SMEAR.step) % SMEAR.round
}

// A diagonal smear over the board in two colors, the board's letters kept.
function smear(grid: Grid, tick: number, colors: [string, string]): void {
	restyle(
		grid,
		(_, x, y) => stripe_of(x, y, tick) < SMEAR.width,
		(x, y) => bg(stripe_of(x, y, tick) < SMEAR.width / HALF ? colors[0] : colors[1]),
	)
}

// A dark-blue band across the middle third, the board above and below it.
function dark_band(grid: Grid, layout: ThemeLayout): void {
	const third = Math.floor(layout.h / THIRDS)

	restyle(
		grid,
		(_, __, y) => y >= third && y < third * HALF,
		() => bg(DARK_BLUE),
	)
}

function green_smear(grid: Grid, _layout: ThemeLayout, tick: number): void {
	smear(grid, tick, [GREEN, YELLOW])
}

// The glitch frames by tick, each one tick long.
const GLITCHES: ReadonlyMap<number, Glitch> = new Map<number, Glitch>([
	[
		GLITCH_AT.rainbow,
		(grid, layout) => {
			bands(grid, layout, RAINBOW)
		},
	],
	[
		GLITCH_AT.cyan,
		(grid, layout) => {
			bands(grid, layout, [BLUE, CYAN, YELLOW_GREEN])
		},
	],
	[GLITCH_AT.tears, tears],
	[
		GLITCH_AT.strips,
		(grid, layout) => {
			bands(grid, layout, STRIPS)
		},
	],
	[GLITCH_AT.smear, green_smear],
	[GLITCH_AT.smear_on, green_smear],
	[
		GLITCH_AT.blue_red,
		(grid, layout) => {
			bands(grid, layout, [BLUE, RED])
		},
	],
	[GLITCH_AT.band, dark_band],
	[GLITCH_AT.band_on, dark_band],
	[
		GLITCH_AT.orange,
		(grid, _layout, tick) => {
			smear(grid, tick, [ORANGE, RED])
		},
	],
])

function share_of(size: number, share: number): number {
	return Math.round(share * (size - 1))
}

function is_in(at: number, [from = 0, to = 0]: ReadonlyArray<number>): boolean {
	return at >= from && at <= to
}

// The orange panel over the middle, the board seen through it; half lit on its first tick.
function panel(grid: Grid, layout: ThemeLayout, tick: number): void {
	const xs = [share_of(layout.w, PLACE.left), share_of(layout.w, PLACE.right)]
	const ys = [share_of(layout.h, PLACE.top), share_of(layout.h, PLACE.bottom)]
	const style = `${PANEL_INK}${bg(tick === BOOT.panel ? PANEL_HALF : ORANGE)}`

	restyle(
		grid,
		(_, x, y) => is_in(x, xs) && is_in(y, ys),
		() => style,
	)
}

// A word on the words' row: its text, the tick it starts typing, its start's share of the width and
// whether its square flickers.
interface Typed {
	word: string
	start: number
	share: number
	is_flickering: boolean
}

const FIRST: Typed = {
	word: WORDS.first,
	start: BOOT.first,
	share: PLACE.first,
	is_flickering: true,
}
const SECOND: Typed = {
	word: WORDS.second,
	start: BOOT.second,
	share: PLACE.second,
	is_flickering: false,
}

// The cells a word's text stands on, a blank either side, cleared of the board's letters so it reads
// alone on the vision (value chosen: the film's text stands on its picture, a grid's letters would
// run into the board's). The word's room takes its gap and square too.
const SQUARE_ROOM = 2

function clear_strip(grid: Grid, at: { x: number; y: number }, width: number): void {
	put(grid, { y: at.y, x: Math.max(0, at.x - 1) }, ' '.repeat(width + HALF))
}

// Whether a word's square shows `age` ticks into its typing: once the word is whole, on the
// flicker's lit ticks where it flickers.
function is_square_lit(typed: Typed, age: number): boolean {
	if (age < typing_ticks(typed.word.length)) return false

	return !typed.is_flickering || FLICKER[age % FLICKER.length] === 1
}

// The words' row: REROUTE typed at the board's pace, its square one gap after it flickering once
// whole; then ALTERNATE POWER, its square steady.
function words(grid: Grid, layout: ThemeLayout, tick: number): void {
	const typed = tick < BOOT.second ? FIRST : SECOND
	const age = tick - typed.start
	const at = { y: share_of(layout.h, PLACE.row), x: share_of(layout.w, typed.share) }

	clear_strip(grid, at, typed.word.length + SQUARE_ROOM)
	put(grid, at, typed.word.slice(0, letters_at(age)), CURSOR)

	if (is_square_lit(typed, age)) {
		put(grid, { y: at.y, x: at.x + typed.word.length + 1 }, '█', CURSOR)
	}
}

// Until the panel: the square waiting at the first word's place, off on the flicker ticks.
function waiting_square(grid: Grid, layout: ThemeLayout, tick: number): void {
	if (Object.values(FLICKER_OFF).includes(tick)) return
	const at = { y: share_of(layout.h, PLACE.row), x: share_of(layout.w, PLACE.first) }

	clear_strip(grid, at, 1)
	put(grid, at, '█', CURSOR)
}

// What draws the square waiting before the panel, on a frame that shows the board.
type Waiting = (grid: Grid, tick: number, state: ThemeState) => void

// One frame of the reboot: the layout, the frame's tick and state, and the waiting square's drawing.
interface Reboot {
	layout: ThemeLayout
	waiting: Waiting
	// Whether the square shows over the glitch frames too (the second version's, as the film shows it).
	is_over_glitches: boolean
}

// A glitch frame where the tick has one, the waiting square over it where the version shows it there.
function is_glitched(grid: Grid, reboot: Reboot, at: { tick: number; state: ThemeState }): boolean {
	const glitch = GLITCHES.get(at.tick)

	if (!glitch) return false
	glitch(grid, reboot.layout, at.tick)
	if (reboot.is_over_glitches) reboot.waiting(grid, at.tick, at.state)

	return true
}

// After the static: a glitch frame, or the board with the square, then the panel and the words.
function vision(grid: Grid, reboot: Reboot, at: { tick: number; state: ThemeState }): void {
	const { tick } = at

	if (is_glitched(grid, reboot, at)) return

	if (tick < BOOT.panel) {
		reboot.waiting(grid, tick, at.state)

		return
	}

	panel(grid, reboot.layout, tick)
	if (tick >= BOOT.first) words(grid, reboot.layout, tick)
}

function reboot_draw(grid: Grid, reboot: Reboot, at: { tick: number; state: ThemeState }): void {
	if (at.tick < GLITCH_AT.rainbow) {
		static_frame(grid, reboot.layout, at.tick)

		return
	}

	vision(grid, reboot, at)
}

// The first reboot whole; `waiting` draws the square before the panel in place of this version's
// own and over the glitch frames as well (the second version waits where its large letters start).
function skynet_opening(layout: ThemeLayout, waiting?: Waiting): ThemePart {
	const reboot: Reboot = {
		layout,
		is_over_glitches: waiting !== undefined,
		waiting:
			waiting ??
			((grid, tick) => {
				waiting_square(grid, layout, tick)
			}),
	}

	return {
		ticks: BOOT.cut,
		note: 'the machine reboots: static, the red vision at once through glitches, an orange panel, REROUTE · ALTERNATE POWER',
		draw: (grid, tick, state) => {
			reboot_draw(grid, reboot, { tick, state })
		},
	}
}

// Whether the reboot draws a glitch frame, the static's included, on `tick`.
function is_glitch(tick: number): boolean {
	return tick <= GLITCH_AT.rainbow || GLITCHES.has(tick)
}

const run_board_theme_skynet_opening = {
	BOOT,
	GLITCH_AT,
	PLACE,
	WORDS,
	is_glitch,
	share_of,
	skynet_opening,
}

export { run_board_theme_skynet_opening }
export type { Waiting }
