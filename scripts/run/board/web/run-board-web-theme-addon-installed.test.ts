import { describe, expect, it } from 'vitest'
import { run_board_web_theme_addon_installed } from './run-board-web-theme-addon-installed'

// The browser bundle's installed add-ons in kit's own build: none, `run:board:build` replacing the module
// in a project that installs some.

describe('run_board_web_theme_addon_installed.ADDONS', () => {
	it('holds no add-on in kit’s own build', () => {
		expect(run_board_web_theme_addon_installed.ADDONS).toStrictEqual([])
	})
})
