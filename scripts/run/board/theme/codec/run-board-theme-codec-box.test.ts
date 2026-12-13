import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import type { Grid } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { describe, expect, it } from 'vitest'
import { run_board_theme_codec_box } from './run-board-theme-codec-box'

// The radar's idle cardboard-box skit: the box over the player's mark, a guard walking in, two "?"
// over him while he stares, and him walking out.

const { WALK, box_skit, guard_x, is_walking, query_at } = run_board_theme_codec_box
const { row_of } = run_board_theme_host_grid
const BOX = { x: 0, y: 0, w: 25, h: 7 }
const INNER_WIDTH = 23
const STOP = 13
const BOX_MARK = '▣'
const QUERY_AGE = 10

function blank(): Grid {
	return Array.from({ length: BOX.h }, () => row_of('', 'body', BOX.w))
}

function text_of(grid: Grid): string {
	return grid.map((row) => row.map(([ch]) => ch).join('')).join('\n')
}

function skit_at(age: number): string {
	const grid = blank()

	box_skit(grid, BOX, age)

	return text_of(grid)
}

describe('run_board_theme_codec_box.guard_x', () => {
	it('walks in from the right edge, stops right of the box, and walks out by the left', () => {
		expect(guard_x(INNER_WIDTH, 0)).toBe(INNER_WIDTH)
		expect(guard_x(INNER_WIDTH, WALK.stop)).toBe(STOP)
		expect(guard_x(INNER_WIDTH, WALK.stare_end - 1)).toBe(STOP)
		expect(guard_x(INNER_WIDTH, WALK.gone)).toBe(-1)
	})

	it('walks only before his stop and after his stare', () => {
		expect([0, WALK.stop, WALK.stare_end, WALK.gone].map((age) => is_walking(age))).toStrictEqual([
			true,
			false,
			true,
			false,
		])
	})
})

describe('run_board_theme_codec_box.query_at', () => {
	it('shows a "?" over him twice, squashed flat at its end, and none between', () => {
		expect(query_at(0)).toBeUndefined()
		expect(query_at(7)?.[0]).toBe('?')
		expect(query_at(26)?.[0]).toBe('-')
		expect(query_at(27)).toBeUndefined()
		expect(query_at(57)?.[0]).toBe('?')
	})

	it('flashes the "?" white after it grows', () => {
		expect(query_at(7)?.[1]).not.toBe(query_at(10)?.[1])
		expect(query_at(7)?.[1]).toBe(query_at(13)?.[1])
	})
})

describe('run_board_theme_codec_box.box_skit', () => {
	it('puts the box in the middle of the radar while the skit runs, nothing once he is gone', () => {
		expect(skit_at(QUERY_AGE)).toContain(BOX_MARK)
		expect(skit_at(QUERY_AGE)).toContain('?')
		expect(skit_at(WALK.stop)).toContain(BOX_MARK)
		expect(skit_at(WALK.stop)).not.toContain('?')
		expect(skit_at(WALK.gone)).toBe(text_of(blank()))
	})
})
