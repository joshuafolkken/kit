import type { ThemeAddon } from './addon/run-board-theme-addon-api'
import type { ThemeFactory } from './host/run-board-theme-host-types'
import { run_board_theme_addon_load } from './run-board-theme-addon-load'
import { run_board_theme_board_name } from './run-board-theme-board-name'
import { run_board_theme_names } from './run-board-theme-names'

// The one name a theme shows: its display name where it registers one — a built-in's in the names table
// (`run-board-theme-names.ts` → `DISPLAY_NAMES`), an add-on's in its definition (`ThemeAddonDefinition.display`)
// — else its value, the development name. Demo mode's menu shows `display_of` and the board's header
// `board_name_of`, both read here, so the two cannot differ; the theme a board draws is named by kit
// (`named`), never by the theme module itself. The names `--theme` reads (`INPUTS`) are joined here too,
// and an add-on shows its display name only where `--theme` reads it as that add-on, so the menu, the
// header and `--theme` always agree.

const { ADDONS } = run_board_theme_addon_load
const { board_name, named_as } = run_board_theme_board_name
const { DISPLAY_NAMES, KIT_THEMES, THEME_INPUTS } = run_board_theme_names

// The names `--theme` reads as an add-on's value besides it: its display name, which the load check kept
// free of kit's names and the add-ons' values (`run-board-theme-addon-check.ts`), then its aliases.
function names_of(addon: ThemeAddon): ReadonlyArray<string> {
	const { display } = addon.def

	return display === undefined ? addon.aliases : [display, ...addon.aliases]
}

// The add-on's display name and aliases that `inputs` and `values` leave free: a value, or a name read
// as another value, is kept for what it names, the add-on's warned of; one read as the add-on's value
// already is kept quietly.
function free_names(
	addon: ThemeAddon,
	inputs: ReadonlyMap<string, string>,
	values: ReadonlySet<string>,
): Array<string> {
	return names_of(addon).filter((name) => {
		const owner = values.has(name) ? name : inputs.get(name)

		if (owner !== undefined && owner !== addon.value) {
			console.warn(`run:board: theme add-on ${addon.value}: name "${name}" names ${owner}; ignored`)
		}

		return owner === undefined
	})
}

// `inputs` with each of `addons`' display name and aliases joined, in their order, each read as its
// value; `values` are every theme value.
function inputs_with(
	addons: ReadonlyArray<ThemeAddon>,
	inputs: ReadonlyMap<string, string>,
	values: ReadonlyArray<string>,
): ReadonlyMap<string, string> {
	const joined = new Map(inputs)
	const value_set = new Set(values)

	for (const addon of addons) {
		for (const name of free_names(addon, joined, value_set)) joined.set(name, addon.value)
	}

	return joined
}

// Each of `addons`' display names that `inputs` reads as its own value, by that value: one an earlier
// add-on's alias holds is left out, so that add-on shows its value.
function addon_displays(
	addons: ReadonlyArray<ThemeAddon>,
	inputs: ReadonlyMap<string, string>,
): Array<[string, string]> {
	return addons.flatMap((addon): Array<[string, string]> => {
		const { display } = addon.def

		return display !== undefined && inputs.get(display) === addon.value
			? [[addon.value, display]]
			: []
	})
}

// The names `--theme` reads as a value besides the values: the names table's display names and aliases,
// then each loaded add-on's own (`ThemeAddonDefinition.display`, `ThemeAddon.aliases`).
const INPUTS = inputs_with(ADDONS, THEME_INPUTS, [
	...KIT_THEMES,
	...ADDONS.map(({ value }) => value),
])

// Every display name a theme shows, by its theme's value.
const DISPLAYS: ReadonlyMap<string, string> = new Map<string, string>([
	...DISPLAY_NAMES,
	...addon_displays(ADDONS, INPUTS),
])

// The name theme `value` shows: its display name, else the value itself.
function display_of(value: string): string {
	return DISPLAYS.get(value) ?? value
}

// The board's name in theme `value`: `josh-` and the name it shows (`run-board-theme-board-name.ts`).
function board_name_of(value: string): string {
	return board_name(display_of(value))
}

// `factory` with the board it builds named after theme `value`, for a built-in theme and an add-on
// alike.
function named(factory: ThemeFactory, value: string): ThemeFactory {
	return named_as(factory, display_of(value))
}

const run_board_theme_display = {
	DISPLAYS,
	INPUTS,
	addon_displays,
	board_name_of,
	display_of,
	inputs_with,
	named,
}

export { run_board_theme_display }
