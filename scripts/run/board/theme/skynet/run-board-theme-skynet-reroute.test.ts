import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_fixture } from './run-board-theme-skynet-fixture'
import { run_board_theme_skynet_reroute } from './run-board-theme-skynet-reroute'

// The opening at 80x24: the reboot, the square waiting, the panel growing, the words and the route,
// each at the film's instant (a film ms m falls at m / 50 ticks).

const { skynet_reroute } = run_board_theme_skynet_reroute
const { blank_grid, layout_of, row_text, state_at, style_at } = run_board_theme_skynet_fixture
const PART = skynet_reroute(layout_of(80, 24))
const TICK_MS = 50
const FILL = '48;2;250;107;31'

function frame_at(ms: number): ReturnType<typeof blank_grid> {
	const grid = blank_grid(80, 24)
	const time = ms / TICK_MS

	PART.draw(grid, Math.floor(time), state_at(time))

	return grid
}

describe('run_board_theme_skynet_reroute — the part', () => {
	it('lasts the film’s 5.5 s', () => {
		expect(PART.ticks).toBe(110)
	})

	it('grows the panel between ticks from 2.10 s until whole at 2.15 s', () => {
		expect(PART.moving?.(state_at(2120 / TICK_MS))).toBe(true)
		expect(PART.moving?.(state_at(2150 / TICK_MS))).toBe(false)
		expect(PART.moving?.(state_at(2000 / TICK_MS))).toBe(false)
	})

	it('wakes on the film’s next instant or a side block’s next letter, whichever is first', () => {
		const next = PART.next_change?.(state_at(2200 / TICK_MS)) ?? 0

		expect(next).toBeGreaterThan(2200 / TICK_MS)
		expect(next).toBeLessThanOrEqual(2217 / TICK_MS)
		expect(PART.next_change?.(state_at(2120 / TICK_MS))).toBeLessThanOrEqual(2150 / TICK_MS)
	})

	it('fills the whole panel, nothing clipped, once grown', () => {
		const grid = frame_at(2200)

		expect(style_at(grid, 12, 3)).toContain(FILL)
		expect(style_at(grid, 66, 19)).toContain(FILL)
		expect(style_at(grid, 11, 3)).toBe('')
		expect(style_at(grid, 67, 20)).toBe('')
	})
})

describe('run_board_theme_skynet_reroute — the words and the route', () => {
	it('shows REROUTE whole at 2.433 s and gone for ALTERNATE POWER at 3.017 s', () => {
		expect(row_text(frame_at(2450), 11)).toContain('█▀█ █▀▀ █▀█ █▀█ █ █ ▀█▀ █▀▀')
		expect(row_text(frame_at(3020), 11)).not.toContain('█▀▄ █▀▀ █▀█')
	})

	it('drops the text and keeps the square in a dropout', () => {
		const grid = frame_at(3550)

		expect(row_text(grid, 11)).not.toContain('█▀█ █  ')
		expect(row_text(grid, 15)).toContain('████')
	})

	it('lights the square alone before the panel in the film’s stretches', () => {
		expect(row_text(frame_at(500), 11).slice(26, 30)).toBe('████')
		expect(row_text(frame_at(600), 11).slice(26, 30)).not.toBe('████')
	})
})
