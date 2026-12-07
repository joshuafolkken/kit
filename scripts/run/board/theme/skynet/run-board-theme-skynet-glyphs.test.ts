import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_glyphs } from './run-board-theme-skynet-glyphs'

// The opening's large letters: the heavy half-block face, three rows high, a column apart.

const { BIG_CURSOR, GLYPH_ROWS, big_rows, big_width } = run_board_theme_skynet_glyphs

describe('run_board_theme_skynet_glyphs', () => {
	it('draws REROUTE in three rows of half blocks', () => {
		const rows = big_rows('RE')

		expect(rows).toStrictEqual(['█▀█ █▀▀', '█▀▄ █▀▀', '▀ ▀ ▀▀▀'])
		expect(rows).toHaveLength(GLYPH_ROWS)
	})

	it('counts the gaps between letters in the width', () => {
		expect(big_width('R')).toBe(3)
		expect(big_width('REROUTE')).toBe(7 * 3 + 6)
		expect(big_width('W')).toBe(5)
	})

	it('sets a space, and a letter it does not draw, as a blank two columns wide', () => {
		expect(big_width(' ')).toBe(2)
		expect(big_rows('Z')).toStrictEqual(['  ', '  ', '  '])
	})

	it('draws the square as tall as the letters', () => {
		expect(BIG_CURSOR).toStrictEqual(['████', '████', '▀▀▀▀'])
	})
})
