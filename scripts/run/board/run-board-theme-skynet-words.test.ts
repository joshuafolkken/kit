import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_fixture } from './run-board-theme-skynet-fixture'
import { run_board_theme_skynet_words, type Typing } from './run-board-theme-skynet-words'

// The opening's words in the panel: the largest face the panel holds, the square after the letters.

const { band_of, draw_words } = run_board_theme_skynet_words
const { blank_grid, row_text } = run_board_theme_skynet_fixture
const FIRST = 'REROUTE'
const SECOND = 'ALTERNATE POWER'
const WORDS = [FIRST, SECOND]
// The panel at 80x24 (`run-board-theme-skynet-reroute.ts` → `panel_of`).
const PANEL = { x: 12, y: 3, w: 55, h: 17 }
const STYLES = ['text', 'cursor'] as const

function typing(word: string, letters: number): Typing {
	return { word, letters, is_text_on: true, is_cursor_on: true }
}

function drawn(state: Typing): ReturnType<typeof blank_grid> {
	const grid = blank_grid(80, 24)

	draw_words(grid, { panel: PANEL, band: band_of(PANEL, 24, WORDS) }, state, STYLES)

	return grid
}

describe('run_board_theme_skynet_words', () => {
	it('sets the large letters on two lines at 80x24, under the route', () => {
		expect(band_of(PANEL, 24, WORDS)).toMatchObject({
			is_big: true,
			is_split: true,
			top: 11,
			rows: 7,
		})
	})

	it('sets plain capitals on the middle row where no face fits', () => {
		const small = { x: 0, y: 0, w: 10, h: 4 }

		expect(band_of(small, 24, WORDS)).toMatchObject({ is_big: false, is_spaced: false, rows: 1 })
	})

	it('stands the square one gap off the whole word', () => {
		const grid = drawn(typing(FIRST, 7))

		expect(row_text(grid, 11).slice(26, 53)).toBe('█▀█ █▀▀ █▀█ █▀█ █ █ ▀█▀ █▀▀')
		expect(row_text(grid, 11).slice(55, 59)).toBe('████')
	})

	it('waits at the first letter’s place before any letter', () => {
		const grid = drawn(typing(FIRST, 0))

		expect(row_text(grid, 11).slice(26, 30)).toBe('████')
		expect(row_text(grid, 11).slice(30)).toBe(' '.repeat(50))
	})

	it('leads the letters on the second line in the next letter’s cell', () => {
		const grid = drawn(typing(SECOND, 11))

		expect(row_text(grid, 15).slice(29, 32)).toBe('█▀█')
		expect(row_text(grid, 15).slice(33, 37)).toBe('████')
	})

	it('shows the square alone while the text is off', () => {
		const grid = drawn({ ...typing(SECOND, 15), is_text_on: false })

		expect(row_text(grid, 11).trim()).toBe('')
		expect(row_text(grid, 15).trim()).toBe('████')
	})
})
