import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Cell, Grid, ThemeLayout } from './run-board-theme-host-types'
import { run_board_theme_skynet_ending_hud } from './run-board-theme-skynet-ending-hud'
import { run_board_theme_skynet_ending_times } from './run-board-theme-skynet-ending-times'

// The shutdown's first act, before the picture collapses (YouTube cmmbBo8RYoE from 160.27 s;
// https://youtu.be/cmmbBo8RYoE?t=160): the HUD over the vision, rolling, shearing and jittering frame
// by frame; vertical-roll frames with black bars; chevron hatch frames with the HUD ghosting through;
// clean frames between. Each a whole frame of the film's, at the film's frames (29.97 fps). In cells:
// a shear is each row turned sideways by whole cells, a roll the rows turned by whole rows, the hatch
// a chevron of lit backgrounds over the board's own text (translucent: the glyphs stay).

/* eslint-disable @typescript-eslint/no-magic-numbers -- a frame's look is its numbers */

const { bg } = run_board_theme_host_grid
const { draw_hud } = run_board_theme_skynet_ending_hud
const { FRAME_MS, SHOT, within } = run_board_theme_skynet_ending_times

const BLACK: Cell = [' ', bg('0;0;0')]
// The hatch's light lines over the red (read #C66464 on #AA3E30).
const HATCH = bg('198;100;100')
// The widest shear, in cells either way, and the bars' rows.
const SHEAR = 3
const BAR_ROWS = 2
const HALF = 2
const HASH = 2_654_435_761
const HASH_SPAN = 4_294_967_296

// A frame's own number, the same on every draw of it.
function hash_of(frame: number, salt: number): number {
	return ((frame + salt) * HASH) % HASH_SPAN
}

function turned<T>(items: ReadonlyArray<T>, by: number): Array<T> {
	const shift = ((by % items.length) + items.length) % items.length

	return [...items.slice(shift), ...items.slice(0, shift)]
}

// The rows sheared by a frame's own slope and jitter.
function shear(grid: Grid, frame: number): void {
	const slope = (hash_of(frame, 1) % (SHEAR * HALF + 1)) - SHEAR
	const jitter = (hash_of(frame, 2) % 3) - 1

	for (const [y, row] of grid.entries()) {
		grid[y] = turned(row, Math.round((slope * y) / Math.max(1, grid.length)) + jitter)
	}
}

// The rows rolled up by a frame's own share of the height, a black bar where the picture wraps.
function roll(grid: Grid, layout: ThemeLayout, frame: number): void {
	const by = Math.max(1, hash_of(frame, 3) % Math.max(1, Math.floor(layout.h / HALF)))
	const rows = turned([...grid], by)
	const seam = layout.h - by

	for (const [y, row] of rows.entries()) {
		const is_bar = y >= seam && y < seam + BAR_ROWS

		grid[y] = is_bar ? row.map(() => BLACK) : row
	}
}

// Whether cell `x`, `y` lies on the chevron: every other pair of columns leans the other way.
function is_hatched(x: number, y: number): boolean {
	const lean = Math.floor(x / HALF) % HALF === 0 ? x + y : x - y

	return ((lean % 3) + 3) % 3 === 0
}

// A chevron of lit backgrounds over the board's own glyphs.
function hatch(grid: Grid): void {
	for (const [y, row] of grid.entries()) {
		grid[y] = row.map(([ch, style], x) => [ch, is_hatched(x, y) ? `${style}${HATCH}` : style])
	}
}

// The board under the HUD at the film frame starting `ms`, as the film shows that frame.
function draw_glitch(grid: Grid, layout: ThemeLayout, ms: number): void {
	const frame = Math.round(ms / FRAME_MS)
	const is_hatch_frame = within(SHOT.hatches, ms)

	draw_hud(grid, layout, is_hatch_frame)
	if (within([SHOT.rolls], ms)) shear(grid, frame)
	if (within(SHOT.roll_bars, ms)) roll(grid, layout, frame)
	if (is_hatch_frame) hatch(grid)
}

const run_board_theme_skynet_ending_glitch = { BLACK, draw_glitch }

export { run_board_theme_skynet_ending_glitch }
