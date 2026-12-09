import { describe, expect, it } from 'vitest'
import { run_board_theme_addon_find } from './run-board-web-theme-addon-find'

// The theme add-on finder the browser's bundle holds in place of the terminal's: no package to find.

describe('run_board_web_theme_addon_find.find', () => {
	it('finds no installed add-on and no project', () => {
		expect(run_board_theme_addon_find.find()).toStrictEqual({
			root: undefined,
			kept: [],
			skipped: [],
		})
	})
})
