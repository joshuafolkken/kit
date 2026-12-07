import { describe, expect, it, vi } from 'vitest'
import { run_board_theme_skynet_fixture } from './run-board-theme-skynet-fixture'
import { run_board_theme_skynet_opening } from './run-board-theme-skynet-opening'

// The reboot's first 2.1 s: static, then glitch frames over the board, what shows over the vision
// drawn on every frame after the static.

const { GLITCH_AT, draw_reboot, is_glitch } = run_board_theme_skynet_opening
const { blank_grid, layout_of, row_text, style_at } = run_board_theme_skynet_fixture
const LAYOUT = layout_of(80, 24)

describe('run_board_theme_skynet_opening', () => {
	it('draws static, the line across the middle from tick 2, and nothing over it', () => {
		const grid = blank_grid(80, 24)
		const over = vi.fn()

		draw_reboot(grid, LAYOUT, 2, over)

		expect(row_text(grid, 12)).toBe('─'.repeat(80))
		expect(style_at(grid, 0, 0)).toContain('48;2;16;23;103')
		expect(over).not.toHaveBeenCalled()
	})

	it('draws the rainbow on its tick, then what shows over it', () => {
		const grid = blank_grid(80, 24)
		const over = vi.fn()

		draw_reboot(grid, LAYOUT, GLITCH_AT.rainbow, over)

		expect(style_at(grid, 0, 0)).toContain('48;2;210;44;40')
		expect(style_at(grid, 0, 23)).toContain('48;2;140;60;200')
		expect(over).toHaveBeenCalledWith(grid)
	})

	it('leaves the board as it is on a clean tick', () => {
		const grid = blank_grid(80, 24)
		const over = vi.fn()

		draw_reboot(grid, LAYOUT, 20, over)

		expect(style_at(grid, 0, 0)).toBe('')
		expect(over).toHaveBeenCalledOnce()
	})
})

describe('run_board_theme_skynet_opening — glitch ticks', () => {
	it('names the glitch ticks, the static’s included', () => {
		expect([0, 5, 10, 28, 37].map((tick) => is_glitch(tick))).toStrictEqual([
			true,
			true,
			true,
			true,
			true,
		])
		expect([6, 20, 38, 41].map((tick) => is_glitch(tick))).toStrictEqual([
			false,
			false,
			false,
			false,
		])
	})
})
