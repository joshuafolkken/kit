import { run_board_theme_ghost_addon } from './ghost/run-board-theme-ghost-addon'
import type { ThemeAddon } from './host/run-board-theme-host-addon'
import type { ThemeDefinition } from './run-board-theme-defs'
import type { Theme } from './run-board-theme-names'

// The theme add-ons kit draws, after its built-in themes and in demo key order. Their names are read
// apart, without loading them, by the names table (`run-board-theme-names.ts` → `ADDON_NAMES`); a value
// in one list and not the other is a type error in `THEME_DEFS`.
const ADDONS = [run_board_theme_ghost_addon.ADDON] as const

type AddonTheme = (typeof ADDONS)[number]['value']

// Each add-on's row of the theme definitions, by its value.
function defs_of(): Readonly<Record<AddonTheme, ThemeDefinition>> {
	const entries = ADDONS.map((addon) => [addon.value, addon.def] as const)

	return Object.fromEntries(entries) as Record<AddonTheme, ThemeDefinition>
}

// Each add-on's factory, by its value.
function factories_of(): ReadonlyArray<readonly [Theme, ThemeAddon['factory']]> {
	return ADDONS.map((addon) => [addon.value, addon.factory] as const)
}

const run_board_theme_addons = { ADDONS, defs_of, factories_of }

export { run_board_theme_addons }
