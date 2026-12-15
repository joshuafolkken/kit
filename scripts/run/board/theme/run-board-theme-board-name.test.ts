import { describe, expect, it } from 'vitest'
import { run_board_theme_addon_fixture } from './addon/run-board-theme-addon-fixture'
import { run_board_theme_board_name } from './run-board-theme-board-name'
import { run_board_theme_demo_fixture } from './run-board-theme-demo-fixture'
import { run_board_theme_display } from './run-board-theme-display'

const { board_name, named_as } = run_board_theme_board_name
const { HOST } = run_board_theme_demo_fixture

describe('run_board_theme_board_name (joshuafolkken/kit#9651)', () => {
	it('names a board `josh-` and the name its theme shows', () => {
		expect(board_name('snake')).toBe('josh-snake')
	})

	it('is the rule the display module names a loaded theme by', () => {
		expect(run_board_theme_display.board_name_of('codec')).toBe(
			board_name(run_board_theme_display.display_of('codec')),
		)
	})

	it('sets only the board of the theme it wraps', () => {
		const { factory } = run_board_theme_addon_fixture.ADDON
		const theme = named_as(factory, 'shown')(HOST.api)

		expect(theme.board).toBe('josh-shown')
		expect(theme.name).toBe(factory(HOST.api).name)
	})
})
