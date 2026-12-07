import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_blocks } from './run-board-theme-skynet-blocks'
import { run_board_theme_skynet_fixture } from './run-board-theme-skynet-fixture'

// The side blocks beside the reboot's panel: each typed at the film's instants, typed again where the
// film retypes it; a word the film does not let us read is a dim mark a glyph.

const { draw_blocks, letter_moments } = run_board_theme_skynet_blocks
const { blank_grid, layout_of, row_text } = run_board_theme_skynet_fixture
// A wide screen, so every block fits beside a centred panel.
const LAYOUT = layout_of(120, 30)
const PANEL = { x: 30, y: 6, w: 60, h: 16 }

function drawn_at(ms: number): ReturnType<typeof blank_grid> {
	const grid = blank_grid(120, 30)

	draw_blocks(grid, { panel: PANEL, layout: LAYOUT }, ms)

	return grid
}

function screen_text(grid: ReturnType<typeof blank_grid>): string {
	return grid.map((_, y) => row_text(grid, y)).join('\n')
}

describe('run_board_theme_skynet_blocks', () => {
	it('shows nothing before the first block clears', () => {
		expect(screen_text(drawn_at(582)).trim()).toBe('')
	})

	it('types SYSTEMS / NOMINAL / ERROR on the third right-top pass, the figures as marks', () => {
		const text = screen_text(drawn_at(3000))

		expect(text).toContain('SYSTEMS')
		expect(text).toContain('NOMINAL')
		expect(text).toContain('ERROR ▪▪▪')
	})

	it('holds CRITICAL / MINIMUM to the cut, the unread words as marks', () => {
		const text = screen_text(drawn_at(5499))

		expect(text).toContain('CRITICAL')
		expect(text).toContain('MINIMUM')
		expect(text).toContain('▪▪ ▪▪▪')
		expect(text).toContain('▪▪▪▪▪▪▪▪▪▪')
	})

	it('drops a block that does not fit beside the panel', () => {
		const grid = blank_grid(70, 30)

		draw_blocks(grid, { panel: { x: 2, y: 6, w: 60, h: 16 }, layout: layout_of(70, 30) }, 5499)

		expect(screen_text(grid)).not.toContain('CRITICAL')
	})

	it('names every letter’s instant, in order', () => {
		const moments = letter_moments()

		expect(moments[0]).toBe(633)
		expect(moments).toStrictEqual(moments.toSorted((left, right) => left - right))
		expect(moments.at(-1)).toBeLessThan(5500)
	})
})
