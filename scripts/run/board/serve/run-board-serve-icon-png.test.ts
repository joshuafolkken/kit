import { crc32, inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { run_board_serve_icon_png } from './run-board-serve-icon-png'

// joshuafolkken/kit#9349: the logo's mark drawn into a square grayscale PNG — a file a browser reads,
// its size as asked, white on black.

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const SIZE = 48
const FILL = 0.9
const SAFE = 0.8
const WIDTH_AT = 16
const HEIGHT_AT = 20
const IDAT_AT = 33
const LENGTH_BYTES = 4
const TYPE_BYTES = 4
const WHITE = 255

// The image's rows as PNG stores them, each a filter byte and its pixels.
function rows_of(png: Buffer): Array<Buffer> {
	const length = png.readUInt32BE(IDAT_AT)
	const start = IDAT_AT + LENGTH_BYTES + TYPE_BYTES
	const pixels = inflateSync(png.subarray(start, start + length))

	return Array.from({ length: SIZE }, (_, row) =>
		pixels.subarray(row * (SIZE + 1), (row + 1) * (SIZE + 1)),
	)
}

describe('run_board_serve_icon_png.png_of', () => {
	const png = run_board_serve_icon_png.png_of(SIZE, FILL)

	it('is a PNG of the size asked, its chunks checked', () => {
		const idat_end = IDAT_AT + LENGTH_BYTES + TYPE_BYTES + png.readUInt32BE(IDAT_AT)

		expect(png.subarray(0, SIGNATURE.length)).toStrictEqual(SIGNATURE)
		expect([png.readUInt32BE(WIDTH_AT), png.readUInt32BE(HEIGHT_AT)]).toStrictEqual([SIZE, SIZE])
		expect(
			png.toString('latin1', IDAT_AT + LENGTH_BYTES, IDAT_AT + LENGTH_BYTES + TYPE_BYTES),
		).toBe('IDAT')
		expect(png.readUInt32BE(idat_end)).toBe(crc32(png.subarray(IDAT_AT + LENGTH_BYTES, idat_end)))
	})

	it('draws the mark white on a black square, each row unfiltered', () => {
		const rows = rows_of(png)
		const pixels = rows.flatMap((row) => [...row.subarray(1)])

		expect(rows.every((row) => row[0] === 0)).toBe(true)
		expect(rows[0]?.[1]).toBe(0)
		expect(Math.max(...pixels)).toBe(WHITE)
	})
})

describe('run_board_serve_icon_png.frame_of', () => {
	it('frames the mark wider for a smaller fill, centred on the same point', () => {
		const full = run_board_serve_icon_png.frame_of(FILL)
		const safe = run_board_serve_icon_png.frame_of(SAFE)

		expect(safe.side).toBeGreaterThan(full.side)
		expect(safe.x + safe.side / 2).toBeCloseTo(full.x + full.side / 2)
		expect(safe.y + safe.side / 2).toBeCloseTo(full.y + full.side / 2)
	})
})
