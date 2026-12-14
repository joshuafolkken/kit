import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import type { Grid, Point } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import {
	run_board_theme_codec_face_cells,
	type FaceName,
	type Image,
} from './run-board-theme-codec-face-cells'
import type { Look } from './run-board-theme-codec-face-shapes'

// The codec portraits written with FIT (joshuafolkken/kit#8917), ported from the confirmed theme
// demo's `fixed-v22-codec-faces.mjs`: each cell's 2 by 4 sub-pixels matched to the quadrant or
// `▂` `▆` glyph and the two greens that come closest. The image is sampled at the sub-pixels'
// own size, so it is used as it is, with no resampling.

const { BUST, RAMP, RAMP_DIM, cached_image, quantized } = run_board_theme_codec_face_cells
const { bg, fg, set_cell } = run_board_theme_host_grid

const SUB = { columns: 2, rows: 4 }
const QUADRANT_ROWS = 2
const BINARY = 2

// A glyph and which of its cell's sub-pixels (row * 2 + column) it covers.
interface Glyph {
	glyph: string
	covers: ReadonlyArray<boolean>
}

const QUADRANTS = [' ', '▘', '▝', '▀', '▖', '▌', '▞', '▛', '▗', '▚', '▐', '▜', '▄', '▙', '▟', '█']
const SUB_PIXELS = SUB.columns * SUB.rows

// Quadrant `index`'s bits: 1 upper left, 2 upper right, 4 lower left, 8 lower right.
function quadrant_covers(index: number): ReadonlyArray<boolean> {
	return Array.from({ length: SUB_PIXELS }, (_, bit) => {
		const row = Math.floor(bit / SUB.columns)
		const quarter = Math.floor(row / QUADRANT_ROWS) * SUB.columns + (bit % SUB.columns)

		return Math.floor(index / BINARY ** quarter) % BINARY === 1
	})
}

function lower_rows(rows: number): ReadonlyArray<boolean> {
	return Array.from({ length: SUB_PIXELS }, (_, bit) => bit >= (SUB.rows - rows) * SUB.columns)
}

const LOWER = { quarter: 1, three_quarters: 3 }

// The quadrants but the blank and the full block, then the lower quarter and three quarters, in
// the demo's order: a tie keeps the first.
const GLYPHS: ReadonlyArray<Glyph> = [
	...QUADRANTS.slice(1, -1).map((glyph, index) => ({ glyph, covers: quadrant_covers(index + 1) })),
	{ glyph: '▂', covers: lower_rows(LOWER.quarter) },
	{ glyph: '▆', covers: lower_rows(LOWER.three_quarters) },
]

interface Fit {
	error: number
	glyph: string
	on: number
	off: number
}

// The mean of the sub-pixels on one side of a glyph, summed in bit order as the demo sums them.
function side_mean(
	values: ReadonlyArray<number>,
	covers: ReadonlyArray<boolean>,
	is_on: boolean,
): number {
	const side = values.filter((_, bit) => covers.at(bit) === is_on)
	let sum = 0

	for (const value of side) sum += value

	return sum / side.length
}

function fit_of(values: ReadonlyArray<number>, { glyph, covers }: Glyph): Fit {
	const on = side_mean(values, covers, true)
	const off = side_mean(values, covers, false)
	let error = 0

	for (const [bit, value] of values.entries()) {
		error += (value - (covers.at(bit) === true ? on : off)) ** BINARY
	}

	return { error, glyph, on, off }
}

// The glyph and two levels that come closest to a cell's sub-pixels.
function fitted(values: ReadonlyArray<number>): Fit {
	let best: Fit = { error: Infinity, glyph: ' ', on: 0, off: 0 }

	for (const glyph of GLYPHS) {
		const fit = fit_of(values, glyph)

		if (fit.error < best.error) best = fit
	}

	return best
}

// How a portrait looks this tick: talking or not, its mouth and eyes, and how far it has opened
// (the share of its height shown, 1 when open).
interface FaceLook extends Look {
	is_talking: boolean
	tick: number
	open: number
}

// The screen's noise over both portraits alike, talking or not (uTocTDcE0PY 14.9-17.2 s, measured
// frame by frame at 30 fps): one bright scan line two video lines thick, about a tenth brighter,
// coming down the whole portrait at 60 px/s — its 145 px height in 2.4 s, here 48 ticks over the
// image's rows — and, slower, a soft band about an eighth of the height tall, a twentieth brighter,
// coming down in 6.6 s. One line and one band at a time; each starts again at the top as it leaves
// the bottom (the video shows no second one in its 2.7 s).
interface Scan {
	ticks: number
	rows: number
	lift: number
}

const SCAN: { line: Scan; band: Scan } = {
	line: { ticks: 48, rows: 1, lift: 0.12 },
	band: { ticks: 132, rows: 3, lift: 0.06 },
}

// The lift a scan, `ticks` to come down the image, gives row `y` this tick.
function scan_lift(scan: Scan, y: number, height: number, tick: number): number {
	const top = Math.floor(((tick % scan.ticks) / scan.ticks) * height)

	return y >= top && y < top + scan.rows ? scan.lift : 0
}

// The scan line and the soft band coming down a portrait.
function lively(image: Image, look: FaceLook): Image {
	return image.map((row, y) => {
		const lift =
			scan_lift(SCAN.line, y, image.length, look.tick) +
			scan_lift(SCAN.band, y, image.length, look.tick)

		return lift > 0 ? row.map((value) => value + lift) : row
	})
}

// The rows shown as a portrait opens: a strip of `share` of its height about its middle.
function open_window(height: number, share: number): { top: number; bottom: number } {
	const shown = Math.max(1, Math.round(height * share))
	const top = Math.floor((height - shown) / BINARY)

	return { top, bottom: top + shown }
}

// The portrait squashed into its opening strip, as the codec's portraits open (uTocTDcE0PY
// 14.63-14.83 s): the whole picture, frame and all, pressed into the strip, dark beyond it.
function squashed(image: Image, share: number): Image {
	if (share >= 1) return image
	const { top, bottom } = open_window(image.length, share)
	const scale = image.length / (bottom - top)

	return image.map((row, y) => {
		if (y < top || y >= bottom) return row.map(() => 0)

		return image[Math.floor((y - top) * scale)] ?? row
	})
}

// Whether cell row `cy` lies wholly outside the opening strip, so it stays blank.
function is_shut_row(cy: number, share: number): boolean {
	const { top, bottom } = open_window(BUST.rows * SUB.rows, share)

	return (cy + 1) * SUB.rows <= top || cy * SUB.rows >= bottom
}

function cell_values(image: Image, cx: number, cy: number): Array<number> {
	return Array.from({ length: SUB_PIXELS }, (_, bit) => {
		const sy = Math.floor(bit / SUB.columns)

		return image[cy * SUB.rows + sy]?.[cx * SUB.columns + (bit % SUB.columns)] ?? 0
	})
}

// One cell of the portrait: its glyph over two greens, a blank when the two are one.
function face_cell(values: ReadonlyArray<number>, colors: ReadonlyArray<string>): [string, string] {
	const { glyph, on, off } = fitted(values)
	const [front, back] = [quantized(on), quantized(off)]
	const style = `${fg(colors[front] ?? '')}${bg(colors[back] ?? '')}`

	return [front === back ? ' ' : glyph, style]
}

// A bust portrait of `face` with its top left at `at`.
function bust_portrait(grid: Grid, at: Point, face: FaceName, look: FaceLook): void {
	const image = squashed(lively(cached_image(face, look, BUST), look), look.open)
	const colors = look.is_talking ? RAMP : RAMP_DIM

	for (let cell = 0; cell < BUST.columns * BUST.rows; cell++) {
		const cx = cell % BUST.columns
		const cy = Math.floor(cell / BUST.columns)
		const at_cell = { y: at.y + cy, x: at.x + cx }

		if (!is_shut_row(cy, look.open)) {
			set_cell(grid, at_cell, face_cell(cell_values(image, cx, cy), colors))
		}
	}
}

const run_board_theme_codec_face_fit = { GLYPHS, bust_portrait, fitted, lively }

export { run_board_theme_codec_face_fit }
export type { FaceLook }
