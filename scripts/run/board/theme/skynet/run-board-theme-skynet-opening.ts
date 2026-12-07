import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import type {
	Cell,
	Grid,
	ThemeLayout,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'

// The first 2.1 s of the TERMINATOR theme's opening (`run-board-theme-skynet-reroute.ts`): the
// machine's reboot before its panel (Terminator 2, YouTube D8kezWRetKA from 6.98, read frame by frame
// on the 1080p section; the film times named below count from the cut at 7.00). Static with tear
// bands, a rainbow burst, then the red vision whole at once — on the board, the board's own content
// under the theme's red vision (`run-board-theme-skynet-vision.ts`) — through glitch bursts. A film
// time t falls on tick floor(t × 20).

const { bg, fg, put, restyle } = run_board_theme_host_grid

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

function orange_smear(grid: Grid, _layout: ThemeLayout, tick: number): void {
	smear(grid, tick, [ORANGE, RED])
}

function rainbow(grid: Grid, layout: ThemeLayout): void {
	bands(grid, layout, RAINBOW)
}

function cyan_bands(grid: Grid, layout: ThemeLayout): void {
	bands(grid, layout, [BLUE, CYAN, YELLOW_GREEN])
}

function strips(grid: Grid, layout: ThemeLayout): void {
	bands(grid, layout, STRIPS)
}

function blue_red(grid: Grid, layout: ThemeLayout): void {
	bands(grid, layout, [BLUE, RED])
}

// The glitch frames by tick, each one tick long.
const GLITCHES: ReadonlyMap<number, Glitch> = new Map<number, Glitch>([
	[GLITCH_AT.rainbow, rainbow],
	[GLITCH_AT.cyan, cyan_bands],
	[GLITCH_AT.tears, tears],
	[GLITCH_AT.strips, strips],
	[GLITCH_AT.smear, green_smear],
	[GLITCH_AT.smear_on, green_smear],
	[GLITCH_AT.blue_red, blue_red],
	[GLITCH_AT.band, dark_band],
	[GLITCH_AT.band_on, dark_band],
	[GLITCH_AT.orange, orange_smear],
])

// The reboot's frame at `tick` over the board: the static; after it the tick's glitch, if it has
// one, and `over` (what shows over the vision, the glitch frames included, as the film shows it).
function draw_reboot(
	grid: Grid,
	layout: ThemeLayout,
	tick: number,
	over: (grid: Grid) => void,
): void {
	if (tick < GLITCH_AT.rainbow) {
		static_frame(grid, layout, tick)

		return
	}

	GLITCHES.get(tick)?.(grid, layout, tick)
	over(grid)
}

// Whether the reboot draws a glitch frame, the static's included, on `tick`.
function is_glitch(tick: number): boolean {
	return tick <= GLITCH_AT.rainbow || GLITCHES.has(tick)
}

const run_board_theme_skynet_opening = { GLITCH_AT, draw_reboot, is_glitch }

export { run_board_theme_skynet_opening }
