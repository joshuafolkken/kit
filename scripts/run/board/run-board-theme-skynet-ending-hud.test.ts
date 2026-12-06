import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_ending_hud } from './run-board-theme-skynet-ending-hud'
import { run_board_theme_skynet_fixture } from './run-board-theme-skynet-fixture'

// The HUD over the shutdown: the film's read texts where they fit, none overlapping or clipped.

const { draw_hud, placed } = run_board_theme_skynet_ending_hud
const { blank_grid, layout_of, row_text } = run_board_theme_skynet_fixture

function screen_text(width: number, height: number): string {
	const grid = blank_grid(width, height)

	draw_hud(grid, layout_of(width, height), false)

	return grid.map((_, y) => row_text(grid, y)).join('\n')
}

interface Box {
	x: number
	y: number
	w: number
	h: number
}

function is_on_screen(box: Box): boolean {
	return box.x >= 0 && box.x + box.w <= 80 && box.y + box.h <= 24
}

function is_apart(box: Box, other: Box): boolean {
	const is_beside = box.x + box.w <= other.x || other.x + other.w <= box.x

	return is_beside || box.y + box.h <= other.y || other.y + other.h <= box.y
}

describe('run_board_theme_skynet_ending_hud', () => {
	it('places every text inside the screen at 80x24, none overlapping', () => {
		const boxes = placed(layout_of(80, 24)).map(({ box }) => box)

		expect(boxes.length).toBeGreaterThan(0)
		expect(boxes.every((box) => is_on_screen(box))).toBe(true)
		expect(
			boxes.every((box, index) => boxes.slice(index + 1).every((other) => is_apart(box, other))),
		).toBe(true)
	})

	it('reads IMMINENT SHUTDOWN and the film’s failure lines', () => {
		const text = screen_text(199, 60)

		expect(text).toContain('IMMINENT SHUTDOWN')
		expect(text).toContain('SYSTEMS FAILURE')
		expect(text).toContain('NEURAL NET MISFIRE')
	})

	it('draws its blocks of 0 every other column', () => {
		expect(screen_text(199, 60)).toContain('0 0 0')
	})
})
