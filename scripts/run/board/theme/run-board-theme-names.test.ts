import path from 'node:path'
import { import_closure, SCRIPTS_DIR } from '#scripts/lib/import-closure'
import { describe, expect, it } from 'vitest'
import { run_board_theme_names } from './run-board-theme-names'

// joshuafolkken/kit#9522: the names table imports nothing but the add-ons' names files and the add-on
// finder, which read package names alone and import no theme, and the `josh` command map's usage reaches
// the theme names through it alone — no theme data, host or sound is loaded by every `josh` command.

const { BUILT_IN_THEMES, THEMES, THEME_ALIASES, THEME_ORDER, ordered } = run_board_theme_names
const FIRST_PARTY = [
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
const THEME_DIR = path.join(SCRIPTS_DIR, 'run/board/theme')
const SOUND_DIR = path.join(SCRIPTS_DIR, 'run/board/sound')
const NAMES_FILE = path.join(THEME_DIR, 'run-board-theme-names.ts')
const PROGRESS_FILE = path.join(SCRIPTS_DIR, 'josh/josh-commands-progress.ts')
const DEFS_FILE = path.join(THEME_DIR, 'run-board-theme-defs.ts')
const FIND_FILE = path.join(THEME_DIR, 'run-board-theme-addon-find.ts')

// A file the command map must not load: a theme's `*-data.ts`, anything under `theme/host/` or `sound/`.
function is_heavy(file: string): boolean {
	const in_theme = file.startsWith(`${THEME_DIR}${path.sep}`)

	if (in_theme && file.endsWith('-data.ts')) return true

	return (
		file.startsWith(path.join(THEME_DIR, 'host') + path.sep) ||
		file.startsWith(SOUND_DIR + path.sep)
	)
}

describe('run_board_theme_names', () => {
	it('imports nothing but add-on names files and the finder, which import no file', () => {
		const imported = import_closure.imports_of(NAMES_FILE)

		expect(imported.length).toBeGreaterThan(1)
		expect(
			imported.filter((file) => !file.endsWith('-names.ts') && file !== FIND_FILE),
		).toStrictEqual([])
		expect(import_closure.externals_of(NAMES_FILE)).toStrictEqual([])
		expect(imported.flatMap((file) => import_closure.imports_of(file))).toStrictEqual([])
	})

	it('reads the installed add-ons with Node’s file and path modules alone', () => {
		expect(
			import_closure.imports_of(NAMES_FILE).flatMap((file) => import_closure.externals_of(file)),
		).toStrictEqual(['node:fs', 'node:path'])
	})

	it('holds no value as an alias, and every alias names a value', () => {
		expect(THEMES.filter((theme) => THEME_ALIASES.has(theme))).toStrictEqual([])
		expect(new Set([...THEMES, ...THEME_ALIASES.values()])).toStrictEqual(new Set(THEMES))
	})
})

// joshuafolkken/kit#45: the shown themes keep the first-party order, a missing one skipped, then every
// other by its value.
describe('run_board_theme_names.ordered', () => {
	it('keeps the first-party order, ghost after isac', () => {
		expect(THEME_ORDER).toStrictEqual(FIRST_PARTY)
	})

	it('shows every installed first-party theme in its order', () => {
		expect(ordered(['ghost', ...BUILT_IN_THEMES])).toStrictEqual(FIRST_PARTY)
	})

	it('moves the themes after a missing one up, still in the order', () => {
		expect(ordered(['isac', 'ghost', 'wopr', 'magi'])).toStrictEqual([
			'wopr',
			'magi',
			'isac',
			'ghost',
		])
	})

	it('shows the add-ons it does not order after those it does, by their values', () => {
		expect(ordered(['zeta', 'ghost', 'alpha', 'wopr'])).toStrictEqual([
			'wopr',
			'ghost',
			'alpha',
			'zeta',
		])
	})

	it('orders the themes a board lists', () => {
		expect(THEMES).toStrictEqual(ordered(THEMES))
	})
})

describe('josh-commands-progress.ts import closure', () => {
	it('loads no theme data, host or sound file', () => {
		const reached = [...import_closure.closure([PROGRESS_FILE])]

		expect(reached.filter((file) => is_heavy(file))).toStrictEqual([])
		expect(reached).not.toContain(DEFS_FILE)
	})

	it('reaches the theme names table', () => {
		expect(import_closure.closure([PROGRESS_FILE]).has(NAMES_FILE)).toBe(true)
	})

	it('would load theme files through the definitions, so the check above can fail', () => {
		const reached = [...import_closure.closure([DEFS_FILE])]

		expect(reached.some((file) => is_heavy(file))).toBe(true)
	})
})
