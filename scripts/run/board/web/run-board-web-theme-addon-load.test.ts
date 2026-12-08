import { run_board_theme_addon_load as terminal_load } from '#scripts/run/board/theme/run-board-theme-addon-load'
import { describe, expect, it } from 'vitest'
import { run_board_theme_addon_load } from './run-board-web-theme-addon-load'

// The theme add-ons the browser's bundle lists in place of the loader: the ones a terminal loads, so a
// served board draws what a terminal does.

describe('run_board_web_theme_addon_load.ADDONS', () => {
	it('lists the add-ons a terminal loads, in their order', () => {
		expect(run_board_theme_addon_load.ADDONS).toStrictEqual(terminal_load.ADDONS)
	})
})
