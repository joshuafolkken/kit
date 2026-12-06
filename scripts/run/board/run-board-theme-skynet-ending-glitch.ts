import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Cell, Grid, ThemeLayout } from './run-board-theme-host-types'
import {
	run_board_theme_skynet_ending_frames,
	type Look,
} from './run-board-theme-skynet-ending-frames'
import { run_board_theme_skynet_ending_hud } from './run-board-theme-skynet-ending-hud'
import { run_board_theme_skynet_ending_times } from './run-board-theme-skynet-ending-times'

// The shutdown's first act, before the picture collapses (YouTube cmmbBo8RYoE from 160.27 s;
// https://youtu.be/cmmbBo8RYoE?t=160): the HUD over the vision, rolling, shearing and jittering frame
// by frame; vertical-roll frames with black bars; chevron hatch frames with the HUD ghosting through;
// clean frames between. Each a whole frame of the film's, at the film's frames (29.97 fps), with its
// measured roll, bar and shear (`run-board-theme-skynet-ending-frames.ts`). In cells, each rounded to
// the nearest: a roll the rows turned by whole rows, its bar whole black rows on the seam (at least
// one), a shear each sixth of the rows turned sideways by whole cells, the hatch a chevron of lit
// backgrounds over the board's own text (translucent: the glyphs stay).

/* eslint-disable @typescript-eslint/no-magic-numbers -- a frame's look is its numbers */

const { bg } = run_board_theme_host_grid
const { draw_hud } = run_board_theme_skynet_ending_hud
const { look_of } = run_board_theme_skynet_ending_frames
const { FRAME_MS } = run_board_theme_skynet_ending_times

const BLACK: Cell = [' ', bg('0;0;0')]
// The hatch's light lines over the red (read #C66464 on #AA3E30).
const HATCH = bg('198;100;100')
const HALF = 2
// The film's shear is read on sixths of the picture's height.
const SHEAR_BANDS = 6

function turned<T>(items: ReadonlyArray<T>, by: number): Array<T> {
	const shift = ((by % items.length) + items.length) % items.length

	return [...items.slice(shift), ...items.slice(0, shift)]
}

// Each sixth of the rows moved sideways by its share of the width (positive right).
function shear(grid: Grid, layout: ThemeLayout, shift: ReadonlyArray<number>): void {
	for (const [y, row] of grid.entries()) {
		const share = shift[Math.floor((y * SHEAR_BANDS) / Math.max(1, layout.h))] ?? 0

		grid[y] = turned(row, -Math.round(share * layout.w))
	}
}

// The black bar's rows, centred on the seam the picture wraps at: [from, to).
function bar_rows(look: Look, layout: ThemeLayout, down: number): readonly [number, number] {
	if (look.bar === undefined) return [0, 0]
	const seam = ((down % layout.h) + layout.h) % layout.h
	const rows = Math.max(1, Math.round(look.bar * layout.h))
	const from = seam - Math.floor(rows / HALF)

	return [from, from + rows]
}

// The rows rolled down by `roll` of the height (negative up), `bar` of it black on the seam.
function roll(grid: Grid, layout: ThemeLayout, look: Look): void {
	const down = Math.round((look.roll ?? 0) * layout.h)
	const [from, to] = bar_rows(look, layout, down)
	const rows = turned([...grid], -down)

	for (const [y, row] of rows.entries()) {
		grid[y] = y >= from && y < to ? row.map(() => BLACK) : row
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
	const look = look_of(Math.round(ms / FRAME_MS))
	const is_hatch_frame = look.hatch === true

	draw_hud(grid, layout, is_hatch_frame)
	if (look.roll !== undefined) roll(grid, layout, look)
	if (look.shift !== undefined) shear(grid, layout, look.shift)
	if (is_hatch_frame) hatch(grid)
}

const run_board_theme_skynet_ending_glitch = { BLACK, draw_glitch }

export { run_board_theme_skynet_ending_glitch }
