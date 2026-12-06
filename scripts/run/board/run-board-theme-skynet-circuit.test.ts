import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_circuit } from './run-board-theme-skynet-circuit'

// The panel's circuit: traces placed as shares of the panel, clipped to it; bends in corner glyphs.

const { HEAVY_INK, THIN_INK, at_share, inked, path_cells, tiny_row, traces } =
	run_board_theme_skynet_circuit
const PANEL = { x: 12, y: 3, w: 55, h: 17 }

describe('run_board_theme_skynet_circuit', () => {
	it('places a share of the area on its cells, the far edge included', () => {
		expect(at_share(PANEL, { x: 0, y: 0 })).toStrictEqual({ x: 12, y: 3 })
		expect(at_share(PANEL, { x: 1, y: 1 })).toStrictEqual({ x: 66, y: 19 })
	})

	it('steps a path one cell at a time, diagonals included', () => {
		const cells = path_cells([
			{ x: 0, y: 0 },
			{ x: 2, y: 0 },
			{ x: 4, y: 2 },
		])

		expect(cells.map(({ x, y }) => `${String(x)},${String(y)}`)).toStrictEqual([
			'0,0',
			'1,0',
			'2,0',
			'3,1',
			'4,2',
		])
	})
})

describe('run_board_theme_skynet_circuit — drawing', () => {
	it('draws a bend in the corner that joins its two sides', () => {
		const cells = [
			{ x: 0, y: 0 },
			{ x: 1, y: 0 },
			{ x: 1, y: 1 },
		]

		expect(
			inked(cells, THIN_INK)
				.map(({ ch }) => ch)
				.join(''),
		).toBe('─┐│')
		expect(
			inked(cells, HEAVY_INK)
				.map(({ ch }) => ch)
				.join(''),
		).toBe('━┓┃')
	})

	it('keeps every trace inside the panel', () => {
		const marks = traces(PANEL)

		expect(marks.length).toBeGreaterThan(0)
		expect(marks.every(({ x, y }) => x >= 12 && x <= 66 && y >= 3 && y <= 19)).toBe(true)
	})

	it('runs the tiny text two cells in from each side, its gaps left blank', () => {
		const row = tiny_row(PANEL, 3)

		expect(row[0]).toStrictEqual({ x: 14, y: 3, ch: '⠶' })
		expect(Math.max(...row.map(({ x }) => x))).toBeLessThanOrEqual(64)
		expect(row.some(({ ch }) => ch === ' ')).toBe(false)
	})
})
