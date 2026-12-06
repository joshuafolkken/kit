import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Cell, Grid, ThemeLayout, ThemePart, ThemeState } from './run-board-theme-host-types'

// The picture tube switching on and off (joshuafolkken/kit#8917), ported from the confirmed theme demo:
// a dot at the centre of a black screen, a line running out from it to both edges, then the picture
// opening upward and downward from that line. Switching off is the same, backward: the picture closes
// to a line, the line draws in to a dot, the dot fades. Between two ticks the line and the picture
// move one cell, one row, at a time — the sides taking turns — from one tick's reach to the next's,
// and the dot's red fades on the continuous time; with smoothness off, the ticks' frames alone.

const { BOLD, ESC, bg, fg, restyle } = run_board_theme_host_grid

interface Half {
	w: number
	h: number
}

// How far the picture reaches from the centre: the columns left and right, the rows up and down.
interface Reach {
	left: number
	right: number
	up: number
	down: number
}

const TUBE = { dot: 8, line: 12, open: 16, settle: 6, fade: 10, hold: 20 }
const TUBE_BLACK = bg('0;0;0')
const WHITE = fg('255;255;255')
const TUBE_GLOW = `${WHITE}${bg('255;235;230')}`
const TUBE_SPARK = `${WHITE}${bg('255;150;140')}`
const TUBE_BLOOM = `${WHITE}${BOLD}`
// The dot grows on its third tick, and sparks red two ticks in four; the opened picture blooms two.
const DOT = { grow: 2, every: 4, spark: 2, bloom: 2 }
// The dying dot's red: its full level and its green and blue shares.
const EMBER = { full: 255, green: 0.35, blue: 0.3 }
const SMOOTH = { rise: 3, fall: 2 }
const HALF = 2
const BLACK_CELL: Cell = [' ', TUBE_BLACK]

function eased(share: number): number {
	const clamped = Math.min(1, Math.max(0, share))

	return clamped * clamped * (SMOOTH.rise - SMOOTH.fall * clamped)
}

// A half width or height, both sides alike.
function even(half: Half): Reach {
	return { left: half.w, right: half.w, up: half.h, down: half.h }
}

interface TubeSight {
	board: Grid
	layout: ThemeLayout
	reach: Reach
	glow: string
}

// Whether column `x` is inside the picture's width.
function is_lit_column(sight: TubeSight, x: number): boolean {
	const off = x - Math.floor(sight.layout.w / HALF)

	return off >= -sight.reach.left && off <= sight.reach.right
}

function tube_cell(
	sight: TubeSight,
	from: Array<Cell> | undefined,
	x: number,
	is_edge: boolean,
): Cell {
	if (!is_lit_column(sight, x)) return BLACK_CELL
	if (!from || is_edge) return [' ', sight.glow]

	return from[x] ?? BLACK_CELL
}

// The board row the picture shows `off` rows from its centre row, squeezed into the rows its side
// reaches.
function source_row(rows: number, off: number, side: number): number {
	const center_y = Math.floor(rows / HALF)
	const squeezed = side > 0 ? (off * (rows / HALF)) / side : 0

	return Math.min(rows - 1, Math.max(0, Math.round(center_y + squeezed)))
}

// Row `y` as the tube shows it: black outside the picture; inside, the board row squeezed toward
// the centre row lands here, its top and bottom edges glowing while the picture is not full height.
function tube_row(sight: TubeSight, y: number): Array<Cell> {
	const { h: rows, w: columns } = sight.layout
	const off = y - Math.floor(rows / HALF)
	const { up, down } = sight.reach
	const side = off < 0 ? up : down

	if (Math.abs(off) > side) return Array.from({ length: columns }, () => BLACK_CELL)
	const from = up + down > 0 ? sight.board[source_row(rows, off, side)] : undefined
	const is_edge = side < Math.ceil(rows / HALF) && Math.abs(off) === side

	return Array.from({ length: columns }, (_, x) => tube_cell(sight, from, x, is_edge))
}

// The grid as the tube shows it with the picture reaching `reach` from the centre.
function tube_reach(grid: Grid, layout: ThemeLayout, reach: Reach, glow = TUBE_GLOW): void {
	const sight = { board: [...grid], layout, reach, glow }

	for (let y = 0; y < layout.h; y++) grid[y] = tube_row(sight, y)
}

// The grid as the tube shows it with the picture `half.w` cells either side of the centre and
// `half.h` rows above and below it.
function tube_picture(grid: Grid, layout: ThemeLayout, half: Half, glow = TUBE_GLOW): void {
	tube_reach(grid, layout, even(half), glow)
}

// A half width or height that a phase's `at(tick)` gives at each tick, `time` ticks in: the tick's at
// its boundary; between, the cells or rows to the next tick's come one at a time, the side ahead
// taking the odd one — the leading side `up`/`left`, `first` true.
function between(at: (tick: number) => number, time: number): { first: number; second: number } {
	const tick = Math.floor(time)
	const from = at(tick) * HALF
	const units = from + Math.trunc((time - tick) * (at(tick + 1) * HALF - from))

	return { first: Math.ceil(units / HALF), second: Math.floor(units / HALF) }
}

// Whether a phase's half moves within the tick `tick`.
function is_moving(at: (tick: number) => number, tick: number): boolean {
	return at(tick) !== at(tick + 1)
}

// The part's moment: the tick it is drawn at and the share of it gone by.
function moment(tick: number, state: ThemeState): number {
	return tick + state.time - state.tick
}

// The line's half width and the picture's half height, switching on, by the tick.
function line_out(layout: ThemeLayout, tick: number): number {
	return Math.ceil(eased((tick - TUBE.dot + 1) / TUBE.line) * (layout.w / HALF))
}

function open_out(layout: ThemeLayout, tick: number): number {
	const opened = tick - TUBE.dot - TUBE.line

	return Math.max(1, Math.ceil(eased((opened + 1) / TUBE.open) * (layout.h / HALF)))
}

// The phase switching on at `tick`: the line running out, the picture opening, or neither.
function opening_phase(layout: ThemeLayout, tick: number): ((at: number) => number) | undefined {
	if (tick < TUBE.dot) return undefined
	if (tick < TUBE.dot + TUBE.line) return (at) => line_out(layout, at)

	return tick < TUBE.dot + TUBE.line + TUBE.open ? (at) => open_out(layout, at) : undefined
}

function opening_reach(layout: ThemeLayout, time: number): Reach {
	const tick = Math.floor(time)

	if (tick < TUBE.dot + TUBE.line) {
		const { first, second } = between((at) => line_out(layout, at), time)

		return { left: first, right: second, up: 0, down: 0 }
	}

	const { first, second } = between((at) => open_out(layout, at), time)

	return { left: layout.w, right: layout.w, up: first, down: second }
}

// The dot alone on the black screen, sparking.
function tube_dot(grid: Grid, layout: ThemeLayout, tick: number): void {
	const glow = tick % DOT.every < DOT.spark ? TUBE_GLOW : TUBE_SPARK

	tube_picture(grid, layout, { w: tick < DOT.grow ? 0 : 1, h: 0 }, glow)
}

function tube_on_draw(grid: Grid, layout: ThemeLayout, time: number): void {
	const tick = Math.floor(time)

	if (tick < TUBE.dot) {
		tube_dot(grid, layout, tick)

		return
	}

	if (opening_phase(layout, tick)) {
		tube_reach(grid, layout, opening_reach(layout, time))

		return
	}

	// The picture has opened: it blooms pale for two ticks, then settles.
	if (tick - TUBE.dot - TUBE.line >= TUBE.open + DOT.bloom) return
	restyle(
		grid,
		([, style]) => !style.startsWith(ESC),
		() => TUBE_BLOOM,
	)
}

function tube_on(layout: ThemeLayout): ThemePart {
	return {
		ticks: TUBE.dot + TUBE.line + TUBE.open + TUBE.settle,
		note: 'the tube switches on: a dot, a line out to both edges, the picture opening up and down',
		draw: (grid, tick, state) => {
			tube_on_draw(grid, layout, moment(tick, state))
		},
		moving: (state) => {
			const phase = opening_phase(layout, state.tick)

			return phase !== undefined && is_moving(phase, state.tick)
		},
	}
}

// The picture's half height and the line's half width, switching off, by the tick.
function close_in(layout: ThemeLayout, tick: number): number {
	return Math.floor((1 - eased((tick + 1) / TUBE.open)) * (layout.h / HALF))
}

function line_in(layout: ThemeLayout, tick: number): number {
	const drawn = tick - TUBE.open

	return Math.max(1, Math.floor((1 - eased((drawn + 1) / TUBE.line)) * (layout.w / HALF)))
}

// The dying dot's red level `faded` ticks after the line has drawn in.
function ember_level(faded: number): number {
	return Math.round(EMBER.full * Math.max(0, 1 - (faded - TUBE.dot + 1) / TUBE.fade))
}

// The phase switching off at `tick`: the picture closing, the line drawing in, the dot fading.
function closing_phase(layout: ThemeLayout, tick: number): ((at: number) => number) | undefined {
	if (tick < TUBE.open) return (at) => close_in(layout, at)
	if (tick < TUBE.open + TUBE.line) return (at) => line_in(layout, at)
	const faded = TUBE.open + TUBE.line + TUBE.dot

	return tick >= faded && tick < faded + TUBE.fade
		? (at) => ember_level(at - TUBE.open - TUBE.line)
		: undefined
}

// The picture closing and the line drawing in, then the dot; undefined once the dot fades.
function closing_reach(layout: ThemeLayout, time: number): Reach | undefined {
	const tick = Math.floor(time)

	if (tick < TUBE.open) {
		const { first, second } = between((at) => close_in(layout, at), time)

		return { left: layout.w, right: layout.w, up: second, down: first }
	}

	if (tick < TUBE.open + TUBE.line) {
		const { first, second } = between((at) => line_in(layout, at), time)

		return { left: second, right: first, up: 0, down: 0 }
	}

	return tick - TUBE.open - TUBE.line < TUBE.dot ? even({ w: 1, h: 0 }) : undefined
}

// The dot dims through red and is gone; the screen stays black.
function ember_glow(faded: number): string {
	const ember = ember_level(faded)
	const levels = [ember, Math.round(ember * EMBER.green), Math.round(ember * EMBER.blue)]

	return bg(levels.map(String).join(';'))
}

function tube_off_draw(grid: Grid, layout: ThemeLayout, time: number): void {
	const reach = closing_reach(layout, time)

	if (reach) {
		tube_reach(grid, layout, reach)

		return
	}

	const faded = time - TUBE.open - TUBE.line
	const width = Math.floor(faded) < TUBE.dot + TUBE.fade ? 0 : -1

	tube_picture(grid, layout, { w: width, h: 0 }, ember_glow(faded))
}

function tube_off(layout: ThemeLayout): ThemePart {
	return {
		ticks: TUBE.open + TUBE.line + TUBE.dot + TUBE.fade + TUBE.hold,
		note: 'the tube switches off: the picture closes to a line, the line draws in to a dot, the dot fades',
		draw: (grid, tick, state) => {
			tube_off_draw(grid, layout, moment(tick, state))
		},
		moving: (state: ThemeState) => {
			const phase = closing_phase(layout, state.tick)

			return phase !== undefined && is_moving(phase, state.tick)
		},
	}
}

const run_board_theme_host_tube = { TUBE_GLOW, eased, tube_off, tube_on, tube_picture }

export { run_board_theme_host_tube }
