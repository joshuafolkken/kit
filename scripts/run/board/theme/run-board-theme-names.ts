import { run_board_theme_ghost_names } from './ghost/run-board-theme-ghost-names'

// joshuafolkken/kit#9522: the theme values and their aliases, and nothing else — no import but the
// add-ons' names files, which import nothing, so a reader that needs only the names (the `run:board`
// usage in `josh-commands-progress.ts`) does not load the themes' data, hosts or sounds.
// `run-board-theme-defs.ts` types `THEME_DEFS` by these names, so a row missing or extra is a type error.

// The built-in theme values, each the board's name after `josh-`, in the demo key order.
const BUILT_IN_THEMES = [
	'wopr',
	'trace',
	'flux',
	'codec',
	'nixie',
	'skynet',
	'magi',
	'rk800',
	'isac',
] as const

// The theme add-ons' names (`run-board-theme-addons.ts` → `ADDONS`), in the same order.
const ADDON_NAMES = [run_board_theme_ghost_names.NAMES] as const

type BuiltInTheme = (typeof BUILT_IN_THEMES)[number]
type Theme = BuiltInTheme | (typeof ADDON_NAMES)[number]['value']

// Every theme value in the demo key order: the built-in themes, then the add-ons.
const THEMES: readonly [Theme, ...Array<Theme>] = [
	...BUILT_IN_THEMES,
	...ADDON_NAMES.map(({ value }) => value),
]

// Each add-on's aliases, each read as its value.
function addon_aliases(): Array<[string, Theme]> {
	return ADDON_NAMES.flatMap(({ value, aliases }) =>
		aliases.map((alias): [string, Theme] => [alias, value]),
	)
}

// Issue 4-2: the works' full titles and short names a theme is also launched by, each read as the value
// it names; the board holds only the values.
const THEME_ALIASES: ReadonlyMap<string, Theme> = new Map<string, Theme>([
	['wargames', 'wopr'],
	['matrix', 'trace'],
	['bttf', 'flux'],
	['backtothefuture', 'flux'],
	['metalgear', 'codec'],
	['mgs', 'codec'],
	['steinsgate', 'nixie'],
	['sg', 'nixie'],
	['terminator', 'skynet'],
	['evangelion', 'magi'],
	['eva', 'magi'],
	['detroit', 'rk800'],
	['dbh', 'rk800'],
	['division', 'isac'],
	['shd', 'isac'],
	...addon_aliases(),
])

const run_board_theme_names = { BUILT_IN_THEMES, THEMES, THEME_ALIASES }

export { run_board_theme_names }
export type { BuiltInTheme, Theme }
