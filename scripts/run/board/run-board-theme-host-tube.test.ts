import { describe, expect, it } from 'vitest'
import { run_board_theme_host_fixture } from './run-board-theme-host-fixture'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import { run_board_theme_host_tube } from './run-board-theme-host-tube'
import type { Grid, ThemePart } from './run-board-theme-host-types'

// The picture tube switching on and off: between two ticks the line and the picture move one cell, one
// row, at a time from one tick's reach to the next's; on each tick's boundary the tick's own frame.

const { HOST } = run_board_theme_host_fixture
const { layout } = HOST
const { state_of } = run_board_theme_host_state
const { TUBE_GLOW, eased, tube_off, tube_on } = run_board_theme_host_tube
const BLACK = '\u{1B}[48;2;0;0;0m'
// A tick of the line running out (from tick 8), one of the picture opening (from tick 20), and one of
// the line drawing in as the tube switches off (from tick 16).
const LINE_TICK = 10
const OPEN_TICK = 24
const DRAW_IN_TICK = 20
const HALF = 0.5
const QUARTER = 0.25

// `part` drawn over the board at `time`, its tick and the share of it gone by.
function drawn(part: ThemePart, time: number): Grid {
	const grid = HOST.board.map((row) => [...row])
	const tick = Math.floor(time)

	part.draw(grid, tick, state_of(layout, HOST.events.i, time))

	return grid
}

// The cells of the centre row not black: the line's width.
function line_width(grid: Grid): number {
	const row = grid[Math.floor(layout.h / 2)] ?? []

	return row.filter(([, style]) => style !== BLACK).length
}

// The rows not wholly black: the picture's height.
function picture_rows(grid: Grid): number {
	return grid.filter((row) => row.some(([, style]) => style !== BLACK)).length
}

describe('run_board_theme_host_tube.eased', () => {
	it('eases from 0 to 1, kept to them', () => {
		expect([-1, 0, HALF, 1, 2].map((share) => eased(share))).toStrictEqual([0, 0, HALF, 1, 1])
	})
})

describe('run_board_theme_host_tube.tube_on', () => {
	const part = tube_on(layout)

	it('runs the line out between ticks, never short of the tick’s nor past the next’s', () => {
		const widths = [0, QUARTER, HALF, 1].map((share) => line_width(drawn(part, LINE_TICK + share)))

		expect(widths).toStrictEqual(widths.toSorted((first, second) => first - second))
		expect(widths[0]).toBeLessThan(widths[3] ?? 0)
	})

	it('opens the picture a row at a time between ticks', () => {
		const rows = [0, HALF, 1].map((share) => picture_rows(drawn(part, OPEN_TICK + share)))

		expect(rows).toStrictEqual(rows.toSorted((first, second) => first - second))
		expect(rows[0]).toBeLessThan(rows[2] ?? 0)
	})

	it('moves only while the line runs out or the picture opens', () => {
		const moving = [2, LINE_TICK, OPEN_TICK, part.ticks - 1].map((tick) =>
			part.moving?.(state_of(layout, HOST.events.i, tick)),
		)

		expect(moving).toStrictEqual([false, true, true, false])
	})

	it('glows the dot alone on the black screen as it starts', () => {
		const grid = drawn(part, 4)

		expect(line_width(grid)).toBe(3)
		expect(grid.flat().filter(([, style]) => style === TUBE_GLOW)).toHaveLength(3)
	})
})

describe('run_board_theme_host_tube.tube_off', () => {
	const part = tube_off(layout)

	it('draws the line in between ticks, never past the tick’s nor short of the next’s', () => {
		const widths = [0, HALF, 1].map((share) => line_width(drawn(part, DRAW_IN_TICK + share)))

		expect(widths).toStrictEqual(widths.toSorted((first, second) => second - first))
		expect(widths[0]).toBeGreaterThan(widths[2] ?? 0)
	})

	it('ends on a black screen, still', () => {
		const last = part.ticks - 1

		expect(line_width(drawn(part, last))).toBe(0)
		expect(part.moving?.(state_of(layout, HOST.events.i, last))).toBe(false)
	})
})
