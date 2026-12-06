import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_ending } from './run-board-theme-skynet-ending'
import { run_board_theme_skynet_fixture } from './run-board-theme-skynet-fixture'

// The shutdown at 80x24 on the film's clock: the line across, its ends drawing in, the dot, black.

const { draw_at, skynet_ending } = run_board_theme_skynet_ending
const { blank_grid, layout_of, row_text, state_at, style_at } = run_board_theme_skynet_fixture
const LAYOUT = layout_of(80, 24)
const PART = skynet_ending(LAYOUT)
const LINE_ROW = 13

function frame_at(ms: number): ReturnType<typeof blank_grid> {
	const grid = blank_grid(80, 24)

	draw_at(grid, LAYOUT, ms)

	return grid
}

describe('run_board_theme_skynet_ending — the part', () => {
	it('lasts the shot to black and the held black', () => {
		expect(PART.ticks).toBe(99)
	})

	it('wakes a film frame on, and not once black', () => {
		expect(PART.next_change?.(state_at(0))).toBeCloseTo(1001 / 30 / 50)
		expect(PART.next_change?.(state_at(4000 / 50))).toBe(Infinity)
	})
})

describe('run_board_theme_skynet_ending — the frames', () => {
	it('draws the red line across the whole width at 0.56 of the height', () => {
		const grid = frame_at(2100)

		expect(row_text(grid, LINE_ROW)).toBe('▀'.repeat(80))
		expect(row_text(grid, LINE_ROW - 1).trim()).toBe('')
	})

	it('draws the line’s ends in as the film does', () => {
		const text = row_text(frame_at(84 * (1001 / 30) + 1), LINE_ROW)

		expect(text.indexOf('▀')).toBe(Math.floor(0.417 * 80))
		expect(text.lastIndexOf('▀')).toBe(Math.ceil(0.567 * 80) - 1)
	})

	it('draws the dot two blocks wide in its glow as it forms', () => {
		const grid = frame_at(2880)

		expect(row_text(grid, LINE_ROW).slice(37, 41)).toBe(' ██ ')
		expect(style_at(grid, 37, LINE_ROW)).toContain('48;2;24;80;133')
	})

	it('shrinks the dot to a middle dot before it fades', () => {
		expect(row_text(frame_at(2840 + 1050), LINE_ROW)).toContain('·')
	})

	it('is black after the dot', () => {
		const grid = frame_at(4000)

		expect(row_text(grid, LINE_ROW).trim()).toBe('')
		expect(style_at(grid, 40, LINE_ROW)).toContain('48;2;0;0;0')
	})
})
