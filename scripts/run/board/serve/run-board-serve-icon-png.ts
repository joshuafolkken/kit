import { crc32, deflateSync } from 'node:zlib'
import { run_board_serve_logo } from './run-board-serve-logo'

const HIGH_BYTE = '\u{89}'
const SUBSTITUTE = '\u{1A}'

// joshuafolkken/kit#9349: the logo's mark drawn white on black into a square PNG, for the icons an
// installed served board is shown by (`run-board-serve-icons.ts`). The mark is six rectangles
// (`run-board-serve-logo.ts` → `RECTS`), so it is drawn here with no image library: each pixel is
// shaded by how many of its samples fall on a rectangle, and written as an 8-bit grayscale PNG. The
// outline the splash draws is left out: on black it does not show.

// The square the mark is centred in, in the logo's units: its side is the logo box's diagonal over
// `fill`, so the whole box sits within a circle `fill` of the side across — a maskable icon's safe
// zone at 0.8.
interface Frame {
	x: number
	y: number
	side: number
}

const { BOX, ORIGIN, RECTS } = run_board_serve_logo
const SIGNATURE = Buffer.from(`${HIGH_BYTE}PNG\r\n${SUBSTITUTE}\n`, 'latin1')
const HEADER_BYTES = 13
const HEIGHT_AT = 4
const DEPTH_AT = 8
const BIT_DEPTH = 8
const LENGTH_BYTES = 4
const FILTER_NONE = 0
const WHITE = 255
const HALF = 0.5
// Samples per pixel along each axis.
const SAMPLES = 4
const OFFSETS = Array.from({ length: SAMPLES }, (_, index) => (index + HALF) / SAMPLES)

function frame_of(fill: number): Frame {
	const side = Math.hypot(BOX.width, BOX.height) / fill

	return {
		x: ORIGIN.x + (BOX.width - side) * HALF,
		y: ORIGIN.y + (BOX.height - side) * HALF,
		side,
	}
}

function is_marked(x: number, y: number): boolean {
	return RECTS.some(
		(rect) => x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height,
	)
}

// A pixel's gray: white in the share of its samples on the mark.
function shade(frame: Frame, scale: number, column: number, row: number): number {
	const hits = OFFSETS.flatMap((dy) =>
		OFFSETS.filter((dx) =>
			is_marked(frame.x + (column + dx) * scale, frame.y + (row + dy) * scale),
		),
	)

	return Math.round((WHITE * hits.length) / (SAMPLES * SAMPLES))
}

// One row as PNG stores it: its filter byte, then its pixels.
function row_of(frame: Frame, size: number, row: number): Array<number> {
	const scale = frame.side / size
	const pixels = Array.from({ length: size }, (_, column) => shade(frame, scale, column, row))

	return [FILTER_NONE, ...pixels]
}

function chunk(type: string, data: Buffer): Buffer {
	const length = Buffer.alloc(LENGTH_BYTES)
	const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
	const check = Buffer.alloc(LENGTH_BYTES)

	length.writeUInt32BE(data.length)
	check.writeUInt32BE(crc32(body))

	return Buffer.concat([length, body, check])
}

// A square 8-bit grayscale image, not interlaced: the header's other fields are zero.
function header(size: number): Buffer {
	const data = Buffer.alloc(HEADER_BYTES)

	data.writeUInt32BE(size)
	data.writeUInt32BE(size, HEIGHT_AT)
	data.writeUInt8(BIT_DEPTH, DEPTH_AT)

	return chunk('IHDR', data)
}

// The mark on black, `size` pixels square, its box within `fill` of the side (`Frame`).
function png_of(size: number, fill: number): Buffer {
	const frame = frame_of(fill)
	const rows = Array.from({ length: size }, (_, row) => row_of(frame, size, row))
	const pixels = deflateSync(Buffer.from(rows.flat()))

	return Buffer.concat([
		SIGNATURE,
		header(size),
		chunk('IDAT', pixels),
		chunk('IEND', Buffer.alloc(0)),
	])
}

const run_board_serve_icon_png = { frame_of, png_of }

export { run_board_serve_icon_png }
export type { Frame }
