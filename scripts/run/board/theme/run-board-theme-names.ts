import { run_board_theme_ghost_names } from './ghost/run-board-theme-ghost-names'
import { run_board_theme_addon_find } from './run-board-theme-addon-find'

// joshuafolkken/kit#9522: the theme values and their aliases, and nothing else — no import but the
// add-ons' names files, which import nothing, and the finder of installed add-on packages, which reads
// the project's `package.json` and imports no theme — so a reader that needs only the names (the
// `run:board` usage in `josh-commands-progress.ts`) does not load the themes' data, hosts or sounds.
// These are the values the usage and help list; the values a board can show are the ones that loaded
// (`run-board-theme-defs.ts` → `THEMES`).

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

// The names of the theme add-ons kit ships (`run-board-theme-addon-load.ts`), in the same order.
const ADDON_NAMES = [run_board_theme_ghost_names.NAMES] as const

type BuiltInTheme = (typeof BUILT_IN_THEMES)[number]
// A theme value: a built-in one, or an add-on's, which kit learns only once it finds the add-on — any
// string, the built-in ones still named for the editor.
type Theme = BuiltInTheme | (string & Record<never, never>)

// kit's own theme values: the built-in themes, then the add-ons kit ships.
const KIT_THEMES: readonly [Theme, ...Array<Theme>] = [
	...BUILT_IN_THEMES,
	...ADDON_NAMES.map(({ value }) => value),
]

// The installed add-on packages, split against kit's own values.
const FOUND = run_board_theme_addon_find.find(KIT_THEMES)

// Every theme value in the demo key order: kit's own, then each installed add-on package's, read off
// its package name alone.
const THEMES: readonly [Theme, ...Array<Theme>] = [
	...KIT_THEMES,
	...FOUND.kept.map(({ value }) => value),
]

// Each add-on kit ships' aliases, each read as its value. An installed package's aliases take effect
// once it loads (`run-board-theme-defs.ts` → `THEME_ALIASES`).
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

const run_board_theme_names = { BUILT_IN_THEMES, FOUND, KIT_THEMES, THEMES, THEME_ALIASES }

export { run_board_theme_names }
export type { BuiltInTheme, Theme }
