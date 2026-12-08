// joshuafolkken/kit#9522: the theme values and their aliases, and nothing else — no import, so a
// reader that needs only the names (the `run:board` usage in `josh-commands-progress.ts`) does not
// load the themes' data, hosts or sounds. `run-board-theme-defs.ts` types `THEME_DEFS` by these
// names, so a row missing or extra is a type error.

// The theme values, each the board's name after `josh-`, in the demo key order.
const THEMES = [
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
] as const

type Theme = (typeof THEMES)[number]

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
	['gits', 'ghost'],
	['shell', 'ghost'],
])

const run_board_theme_names = { THEMES, THEME_ALIASES }

export { run_board_theme_names }
export type { Theme }
