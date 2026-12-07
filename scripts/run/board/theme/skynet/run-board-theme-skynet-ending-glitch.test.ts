import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_ending_glitch } from './run-board-theme-skynet-ending-glitch'
import { run_board_theme_skynet_ending_times } from './run-board-theme-skynet-ending-times'
import { run_board_theme_skynet_fixture } from './run-board-theme-skynet-fixture'

// The shutdown's first act at 80x24: each film frame's hatch, roll and shear over the HUD.

const { draw_glitch } = run_board_theme_skynet_ending_glitch
const { FRAME_MS } = run_board_theme_skynet_ending_times
const { blank_grid, layout_of, style_at } = run_board_theme_skynet_fixture
const LAYOUT = layout_of(80, 24)
const HATCH = '48;2;198;100;100'

describe('run_board_theme_skynet_ending_glitch', () => {
	it('lays the chevron hatch over a hatch frame, the glyphs kept', () => {
		const grid = blank_grid(80, 24)

		draw_glitch(grid, LAYOUT, 2 * FRAME_MS)

		expect(style_at(grid, 0, 0)).toContain(HATCH)
		expect(style_at(grid, 1, 0)).not.toContain(HATCH)
	})

	it('rolls the rows down by the frame’s share of the height', () => {
		const grid = blank_grid(80, 24)
		const [mark] = grid

		if (mark) mark[79] = ['X', '']
		draw_glitch(grid, LAYOUT, 15 * FRAME_MS)

		expect(grid[6]?.[79]?.[0]).toBe('X')
	})

	it('leaves a clean frame unrolled and unhatched', () => {
		const grid = blank_grid(80, 24)
		const [mark] = grid

		if (mark) mark[79] = ['X', '']
		draw_glitch(grid, LAYOUT, 5 * FRAME_MS)

		expect(grid[0]?.[79]?.[0]).toBe('X')
		expect(style_at(grid, 0, 0)).not.toContain(HATCH)
	})
})
