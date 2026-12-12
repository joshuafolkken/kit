import { run_board_theme_addon_find } from './run-board-theme-addon-find'

// joshuafolkken/kit#9522: the theme values, their display names and aliases, and nothing else — no import but the
// finder of installed add-on packages, which reads the project's `package.json` and imports no theme — so a reader that needs only the names (the
// `run:board` usage in `josh-commands-progress.ts`) does not load the themes' data, hosts or sounds.
// These are the values found; the values a board can show, and its usage offers, are the ones that
// loaded (`run-board-theme-defs.ts` → `THEMES`).

// The built-in theme values, each its development name (its directory's), the board's name after
// `josh-` where it has no display name (`DISPLAY_NAMES`); the demo key order is `THEME_ORDER`'s.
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

type BuiltInTheme = (typeof BUILT_IN_THEMES)[number]
// A theme value: a built-in one, or an add-on's, which kit learns only once it finds the add-on — any
// string, the built-in ones still named for the editor.
type Theme = BuiltInTheme | (string & Record<never, never>)

// kit's own theme values: the built-in themes.
const KIT_THEMES: readonly [Theme, ...Array<Theme>] = BUILT_IN_THEMES

// joshuafolkken/kit#45: the first-party themes' order — the built-in ones and the add-ons kit made —
// which the shown themes keep, a value here installed or not.
const THEME_ORDER: ReadonlyArray<Theme> = [
	'wopr',
	'trace',
	'flux',
	'codec',
	'nixie',
	'skynet',
	'magi',
	'rk800',
	'isac',
	'ghost',
]
const ORDER_SET: ReadonlySet<Theme> = new Set(THEME_ORDER)

// The themes `values` holds in the order they are shown: those `THEME_ORDER` names in its order, then
// every other by its value.
function ordered(values: readonly [Theme, ...Array<Theme>]): readonly [Theme, ...Array<Theme>] {
	const known = THEME_ORDER.filter((value) => values.includes(value))
	const others = values
		.filter((value) => !ORDER_SET.has(value))
		.toSorted((left, right) => left.localeCompare(right, 'en'))
	const [first = values[0], ...rest] = [...known, ...others]

	return [first, ...rest]
}

// Issue 4-2: the works' full titles and short names a theme is also launched by, each read as the value
// it names; the board holds only the values. An installed add-on's aliases take effect once it loads
// (`run-board-theme-defs.ts` → `THEME_ALIASES`).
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
])

// The display names of the built-in themes that have one, by value: the menu and the board's header show
// it in place of the value (the board `josh-<display>`), and `--theme` reads it as the value; a theme
// without one shows its value (`run-board-theme-display.ts`). The value — the development name — stays
// what `.env` stores, so renaming a display is one edit here.
const DISPLAY_NAMES: ReadonlyMap<BuiltInTheme, string> = new Map<BuiltInTheme, string>([
	['codec', 'snake'],
])

// Every name `--theme` reads besides the values — each display name, then each alias — to the value it
// names.
const THEME_INPUTS: ReadonlyMap<string, Theme> = new Map<string, Theme>([
	...[...DISPLAY_NAMES].map(([value, display]): [string, Theme] => [display, value]),
	...THEME_ALIASES,
])

// joshuafolkken/kit#9621: every name kit holds — each theme value, display name and alias — to the
// theme value it names, so an add-on whose value is one of them is left out, and warned of, whichever it
// is.
const KIT_NAMES: ReadonlyMap<string, Theme> = new Map<string, Theme>([
	...KIT_THEMES.map((value): [string, Theme] => [value, value]),
	...THEME_INPUTS,
])

// The installed add-on packages, split against kit's own names.
const FOUND = run_board_theme_addon_find.find(KIT_NAMES)

// Every theme value in the demo key order (`ordered`): kit's own and each installed add-on package's,
// read off its package name alone.
const THEMES: readonly [Theme, ...Array<Theme>] = ordered([
	...KIT_THEMES,
	...FOUND.kept.map(({ value }) => value),
])

const run_board_theme_names = {
	BUILT_IN_THEMES,
	DISPLAY_NAMES,
	FOUND,
	KIT_NAMES,
	KIT_THEMES,
	THEMES,
	THEME_ALIASES,
	THEME_INPUTS,
	THEME_ORDER,
	ordered,
}

export { run_board_theme_names }
export type { BuiltInTheme, Theme }
