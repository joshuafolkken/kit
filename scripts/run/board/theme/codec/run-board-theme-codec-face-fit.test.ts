import type { Grid } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { describe, expect, it } from 'vitest'
import { run_board_theme_codec_face_cells } from './run-board-theme-codec-face-cells'
import { run_board_theme_codec_face_fit, type FaceLook } from './run-board-theme-codec-face-fit'
import { run_board_theme_codec_face_shapes } from './run-board-theme-codec-face-shapes'

// joshuafolkken/kit#8917: each portrait cell's 2 by 4 sub-pixels fitted to a glyph and two greens.

const { GLYPHS, bust_portrait, fitted, lively } = run_board_theme_codec_face_fit
const { BUST } = run_board_theme_codec_face_cells
const SUB_PIXELS = 8
const SCAN_ROWS = 20
const { MOUTH_SHAPE } = run_board_theme_codec_face_shapes
const LOOK = { mouth: MOUTH_SHAPE.closed, is_blink: false, is_talking: false, tick: 0, open: 1 }

// The strip a portrait opens from (`run-board-theme-codec-talk.ts`, `OPEN.from`).
const OPENING_SHARE = 0.17

function blank_grid(rows: number, columns: number): Grid {
	return Array.from({ length: rows }, () => Array.from({ length: columns }, () => [' ', '']))
}

function portrait(look: FaceLook): Grid {
	const grid = blank_grid(BUST.rows, BUST.columns)

	bust_portrait(grid, { y: 0, x: 0 }, 'commander', look)

	return grid
}

// The rows holding any cell the portrait drew.
function styled_rows(grid: Grid): Array<number> {
	return grid
		.map((row, y) => (row.some(([, style]) => style !== '') ? y : -1))
		.filter((y) => y >= 0)
}

describe('run_board_theme_codec_face_fit.fitted', () => {
	it('offers the fourteen quadrant shapes and the lower quarter and three quarters', () => {
		expect(GLYPHS).toHaveLength(16)
		expect(GLYPHS.every(({ covers }) => covers.length === SUB_PIXELS)).toBe(true)
	})

	it('fits an upper half lit over a dark lower half exactly with ▀', () => {
		const values = [1, 1, 1, 1, 0, 0, 0, 0]

		expect(fitted(values)).toStrictEqual({ error: 0, glyph: '▀', on: 1, off: 0 })
	})

	it('fits a lit bottom row with ▂', () => {
		expect(fitted([0, 0, 0, 0, 0, 0, 1, 1])).toMatchObject({ error: 0, glyph: '▂' })
	})
})

describe('run_board_theme_codec_face_fit portraits', () => {
	it('lifts the rows under the scan line and band, talking or not, the rest left as they are', () => {
		const image = Array.from({ length: SCAN_ROWS }, () => [0.5, 0.5])
		const silent = lively(image, LOOK)

		expect(lively(image, { ...LOOK, is_talking: true })).toStrictEqual(silent)
		expect(silent[0]?.[0]).toBeGreaterThan(0.5)
		expect(silent.at(-1)).toBe(image.at(-1))
	})

	it('writes the bust’s cells at its top left and nothing outside them', () => {
		const grid = blank_grid(BUST.rows + 2, BUST.columns + 2)

		bust_portrait(grid, { y: 1, x: 1 }, 'commander', LOOK)
		const styled = grid.flatMap((row, y) =>
			row.map(([, style], x) => ({ y, x, style })).filter(({ style }) => style !== ''),
		)

		expect(styled).toHaveLength(BUST.rows * BUST.columns)
		expect(
			styled.every(({ y, x }) => y >= 1 && y <= BUST.rows && x >= 1 && x <= BUST.columns),
		).toBe(true)
	})
})

describe('run_board_theme_codec_face_fit opening and mouth', () => {
	it('draws only the strip’s rows about the middle while opening, every row once open', () => {
		const opening = styled_rows(portrait({ ...LOOK, open: OPENING_SHARE }))

		expect(opening.length).toBeGreaterThan(0)
		expect(opening.length).toBeLessThan(BUST.rows)
		expect(opening).not.toContain(0)
		expect(opening).not.toContain(BUST.rows - 1)
		expect(styled_rows(portrait(LOOK))).toHaveLength(BUST.rows)
	})

	it('draws each mouth shape apart while talking', () => {
		const talking = { ...LOOK, is_talking: true }
		const drawn = new Set(
			Object.values(MOUTH_SHAPE).map((mouth) => JSON.stringify(portrait({ ...talking, mouth }))),
		)

		expect(drawn.size).toBe(Object.keys(MOUTH_SHAPE).length)
	})
})
