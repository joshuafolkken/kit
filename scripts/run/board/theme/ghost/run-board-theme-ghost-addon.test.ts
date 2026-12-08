import { describe, expect, it } from 'vitest'
import { run_board_theme_ghost } from './run-board-theme-ghost'
import { run_board_theme_ghost_addon } from './run-board-theme-ghost-addon'
import { run_board_theme_ghost_data } from './run-board-theme-ghost-data'
import { run_board_theme_ghost_names } from './run-board-theme-ghost-names'
import { run_board_theme_ghost_sound } from './run-board-theme-ghost-sound'

// The ghost add-on: one value of data and a factory, written against the contract's first version.

const { ADDON } = run_board_theme_ghost_addon
const { ASSEMBLE } = run_board_theme_ghost_data
const { GHOST, GHOST_END, GHOST_LETTER } = run_board_theme_ghost_sound

describe('run_board_theme_ghost_addon', () => {
	it('carries its names and the contract’s version', () => {
		expect(ADDON.api).toBe(1)
		expect({ value: ADDON.value, aliases: ADDON.aliases }).toStrictEqual(
			run_board_theme_ghost_names.NAMES,
		)
	})

	it('ships its row as data: the board’s name, the wave’s line and its sound', () => {
		expect(ADDON.def).toStrictEqual({
			name: 'josh-ghost',
			intro: { line: ASSEMBLE.line, letter_ms: ASSEMBLE.letter_ms },
			sound: { palette: GHOST, letter: GHOST_LETTER, end: GHOST_END },
		})
	})

	it('draws by the ghost theme', () => {
		expect(ADDON.factory).toBe(run_board_theme_ghost.theme)
	})
})
