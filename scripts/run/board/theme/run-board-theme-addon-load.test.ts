import { describe, expect, it } from 'vitest'
import { run_board_theme_ghost_addon } from './ghost/run-board-theme-ghost-addon'
import { run_board_theme_addon_load } from './run-board-theme-addon-load'
import { run_board_theme_names } from './run-board-theme-names'

// The theme add-ons loaded before the board's first frame.

const { ADDONS } = run_board_theme_addon_load

describe('run_board_theme_addon_load.ADDONS', () => {
	it('holds the ghost add-on once loaded', () => {
		expect(ADDONS).toStrictEqual([run_board_theme_ghost_addon.ADDON])
	})

	it('loads an add-on for every add-on value the names table lists', () => {
		const values = ADDONS.map(({ value }) => value)

		expect(run_board_theme_names.THEMES.slice(-values.length)).toStrictEqual(values)
	})
})
