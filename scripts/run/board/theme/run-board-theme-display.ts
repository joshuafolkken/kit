import type { ThemeFactory } from './host/run-board-theme-host-types'
import { run_board_theme_addon_load } from './run-board-theme-addon-load'
import { run_board_theme_names } from './run-board-theme-names'

// The one name a theme shows: its display name where it registers one — a built-in's in the names table
// (`run-board-theme-names.ts` → `DISPLAY_NAMES`), an add-on's in its definition (`ThemeAddonDefinition.display`)
// — else its value, the development name. Demo mode's menu shows `display_of` and the board's header
// `board_name_of`, both read here, so the two cannot differ; the theme a board draws is named by kit
// (`named`), never by the theme module itself.

const { ADDONS } = run_board_theme_addon_load

// Every registered display name, by its theme's value.
const DISPLAYS: ReadonlyMap<string, string> = new Map<string, string>([
	...run_board_theme_names.DISPLAY_NAMES,
	...ADDONS.flatMap((addon): Array<[string, string]> => {
		const { display } = addon.def

		return display === undefined ? [] : [[addon.value, display]]
	}),
])

// The name theme `value` shows: its display name, else the value itself.
function display_of(value: string): string {
	return DISPLAYS.get(value) ?? value
}

// The board's name in theme `value`: `josh-` and the name it shows.
function board_name_of(value: string): string {
	return `josh-${display_of(value)}`
}

// `factory` with the board it builds named after theme `value`: the one place a themed board's name is
// set, for a built-in theme and an add-on alike.
function named(factory: ThemeFactory, value: string): ThemeFactory {
	return (api) => ({ ...factory(api), board: board_name_of(value) })
}

const run_board_theme_display = { DISPLAYS, board_name_of, display_of, named }

export { run_board_theme_display }
