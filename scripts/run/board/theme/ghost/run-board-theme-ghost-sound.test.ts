import { describe, expect, it } from 'vitest'
import { run_board_theme_ghost_sound } from './run-board-theme-ghost-sound'

// The ghost add-on's sound, as data: its palette, and the letter and end its typing is written from.

const { GHOST, GHOST_END, GHOST_LETTER } = run_board_theme_ghost_sound

describe('run_board_theme_ghost_sound', () => {
	it('names the palette after the theme', () => {
		expect(GHOST.name).toBe('ghost')
	})

	it('ends a PROGRESS with the typed end, and keeps the host’s NOTICE length', () => {
		expect(GHOST.progress_end).toBe(GHOST_END)
		expect(GHOST.notice.ms).toBeUndefined()
	})

	it('types each letter as a quiet tick over a breath of noise', () => {
		expect(GHOST_LETTER.layers).toHaveLength(2)
		expect(GHOST_LETTER.peak).toBeLessThan(GHOST_END.peak + 1)
	})
})
