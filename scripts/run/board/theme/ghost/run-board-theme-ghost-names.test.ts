import { describe, expect, it } from 'vitest'
import { run_board_theme_ghost_names } from './run-board-theme-ghost-names'

// The ghost add-on's names, read by kit's names table without loading the theme.

describe('run_board_theme_ghost_names', () => {
	it('names the board ghost, also read as gits and shell', () => {
		expect(run_board_theme_ghost_names.NAMES).toStrictEqual({
			value: 'ghost',
			aliases: ['gits', 'shell'],
		})
	})
})
