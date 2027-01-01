import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { run_board_sound_name } from '#scripts/run/board/sound/run-board-sound-name'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ThemeAddon } from './addon/run-board-theme-addon-api'
import { run_board_theme_addon_fixture } from './addon/run-board-theme-addon-fixture'
import { run_board_theme_addon_find } from './run-board-theme-addon-find'
import { run_board_theme_addon_load } from './run-board-theme-addon-load'
import type { run_board_theme_defs } from './run-board-theme-defs'
import type { run_board_theme_display } from './run-board-theme-display'
import { run_board_theme_names } from './run-board-theme-names'
import type { run_board_theme_registry } from './run-board-theme-registry'

// The theme add-ons loaded before the board's first frame: each package a project installs, read from a
// fake project in a temporary directory — its packages written straight into its `node_modules`, nothing
// installed. Each fake package's `ADDON` is built by `FIXTURE` from the test-only add-on under its own
// value.

const { ADDONS, load } = run_board_theme_addon_load
const { KIT_NAMES, KIT_THEMES } = run_board_theme_names
const { find: find_addons } = run_board_theme_addon_find
// A load failure's message, which names the platform's resolver, cut to its first words.
const LOAD_ERROR = /\((Cannot find)[^)]*\)$/u
const create_directory = temporary_directory('suite')
const FIXTURE = 'josh_theme_fixture'
const MANIFEST = 'package.json'
// Each fake package by name: the body of its `index.js`, or none for one declared but never installed.
const FAKE = 'josh-theme-fake'
const SCOPED = '@scope/josh-theme-scoped'
const PACKAGES: ReadonlyArray<readonly [string, string | undefined]> = [
	[FAKE, `export const ADDON = globalThis.${FIXTURE}('fake')`],
	[SCOPED, `export const ADDON = globalThis.${FIXTURE}('scoped', 'shown')`],
	['josh-theme-clash', `export const ADDON = globalThis.${FIXTURE}('clash', 'snake')`],
	['josh-theme-broken', 'export const NOT_AN_ADDON = 1'],
	['josh-theme-future', `export const ADDON = { ...globalThis.${FIXTURE}('future'), api: 2 }`],
	['josh-theme-misnamed', `export const ADDON = globalThis.${FIXTURE}('other')`],
	['josh-theme-missing', undefined],
	['josh-theme-wopr', `export const ADDON = globalThis.${FIXTURE}('wopr')`],
	['josh-theme-mgs', `export const ADDON = globalThis.${FIXTURE}('mgs')`],
	['@other/josh-theme-fake', `export const ADDON = globalThis.${FIXTURE}('fake')`],
]

// The test-only add-on under `value`, with an alias of its own and, where given, a display name.
function fixture(value: string, display?: string): ThemeAddon<string> {
	const { ADDON } = run_board_theme_addon_fixture
	const definition = display === undefined ? ADDON.def : { ...ADDON.def, display }

	return { ...ADDON, value, aliases: [`${value}-alias`], def: definition }
}

// `package_name` written into `root`'s `node_modules`, its `index.js` holding `body`.
function installed(root: string, package_name: string, body: string): void {
	const directory = path.join(root, 'node_modules', package_name)
	const manifest = { name: package_name, type: 'module', main: 'index.js' }

	mkdirSync(directory, { recursive: true })
	writeFileSync(path.join(directory, MANIFEST), JSON.stringify(manifest))
	writeFileSync(path.join(directory, 'index.js'), body)
}

// The fake project: every package declared in its package.json, those with a body installed.
function project(): string {
	const root = create_directory('josh-addon-load-')
	const dependencies = Object.fromEntries(PACKAGES.map(([name]) => [name, '1.0.0']))

	writeFileSync(path.join(root, MANIFEST), JSON.stringify({ name: 'consumer', dependencies }))
	for (const [name, body] of PACKAGES) if (body !== undefined) installed(root, name, body)

	return root
}

Reflect.set(globalThis, FIXTURE, fixture)
const ROOT = project()

// The digest of the code text `package_name` is installed with in the fake project.
function code_digest_in_project(package_name: string): string {
	const file = path.join(ROOT, 'node_modules', package_name, 'index.js')

	return run_board_sound_name.digest(readFileSync(file, 'utf8'))
}

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
})

describe('run_board_theme_addon_load.ADDONS', () => {
	it('holds none where the project installs none, the names table listing kit’s own alone', () => {
		expect(ADDONS).toStrictEqual([])
		expect(run_board_theme_names.THEMES).toStrictEqual(KIT_THEMES)
	})
})

// The warnings `load` gave for the fake project, and the values it loaded.
// in the order the imports settle, so held as a set.
async function loaded_from_project(): Promise<{ values: Array<string>; warned: Set<string> }> {
	const warn = vi.spyOn(console, 'warn').mockReturnValue()
	const addons = await load(find_addons(KIT_NAMES, ROOT))

	return {
		values: addons.map(({ value }) => value),
		warned: new Set(warn.mock.calls.map(([text]) => String(text).replace(LOAD_ERROR, '($1…)'))),
	}
}

// The modules a board reads its themes by, loaded afresh for the fake project.
async function board_in_project(): Promise<{
	names: typeof run_board_theme_names
	values: ReadonlyArray<string>
	defs: typeof run_board_theme_defs
	display: typeof run_board_theme_display
	factory_of: typeof run_board_theme_registry.factory_of
}> {
	vi.stubEnv(run_board_theme_addon_find.ROOT_ENV, ROOT)
	vi.spyOn(console, 'warn').mockReturnValue()
	vi.resetModules()
	const names = await import('./run-board-theme-names')
	const defs = await import('./run-board-theme-defs')
	const display = await import('./run-board-theme-display')
	const registry = await import('./run-board-theme-registry')

	return {
		names: names.run_board_theme_names,
		values: defs.run_board_theme_defs.THEME_VALUES,
		defs: defs.run_board_theme_defs,
		display: display.run_board_theme_display,
		factory_of: registry.run_board_theme_registry.factory_of,
	}
}

describe('run_board_theme_addon_load.load from a project', () => {
	it('loads each plain and scoped package that fits, in the order found', async () => {
		const { values } = await loaded_from_project()

		expect(values).toStrictEqual(['fake', 'scoped'])
	})

	it('carries the digest of the code text each add-on was imported from', async () => {
		vi.spyOn(console, 'warn').mockReturnValue()
		const addons = await load(find_addons(KIT_NAMES, ROOT))

		expect(addons.map(({ code_digest }) => code_digest)).toStrictEqual([
			code_digest_in_project(FAKE),
			code_digest_in_project(SCOPED),
		])
	})

	it('warns of and skips each package it cannot draw, naming why', async () => {
		const { warned } = await loaded_from_project()
		const skipped = 'run:board: skipped theme add-on'

		expect(warned).toStrictEqual(
			new Set([
				`${skipped} josh-theme-wopr: the theme "wopr" is kit's own`,
				`${skipped} josh-theme-mgs: the theme "mgs" is kit's alias for "codec"`,
				`${skipped} @other/josh-theme-fake: the theme "fake" is taken by josh-theme-fake`,
				`${skipped} josh-theme-broken: it exports no ADDON`,
				`${skipped} josh-theme-future: api 2 is not supported (this kit reads api 1)`,
				`${skipped} josh-theme-misnamed: its value "other" is not "misnamed", the name its package gives`,
				`${skipped} josh-theme-clash: its display name "snake" names codec`,
				`${skipped} josh-theme-missing: it cannot be loaded (Cannot find…)`,
			]),
		)
	})
})

// A theme repository named `name` beside `app`, importable by its own name through `exports`; its
// built `index.js` holds `body`, or it has no build where `body` is none.
function repository_beside(app: string, name: string, body: string | undefined): void {
	const directory = path.join(path.dirname(app), name)
	const manifest = { name, type: 'module', exports: './dist/index.js' }

	mkdirSync(directory, { recursive: true })
	writeFileSync(path.join(directory, MANIFEST), JSON.stringify(manifest))
	if (body === undefined) return
	mkdirSync(path.join(directory, 'dist'))
	writeFileSync(path.join(directory, 'dist', 'index.js'), body)
}

describe('run_board_theme_addon_load.load beside a project', () => {
	it('imports each repository beside the project from its own directory, warning of one not built', async () => {
		const app = path.join(create_directory('josh-addon-load-beside-'), 'app')
		const warn = vi.spyOn(console, 'warn').mockReturnValue()

		mkdirSync(app)
		writeFileSync(path.join(app, MANIFEST), '{}')
		repository_beside(app, 'josh-theme-near', `export const ADDON = globalThis.${FIXTURE}('near')`)
		repository_beside(app, 'josh-theme-bare', undefined)
		const addons = await load(find_addons(KIT_NAMES, app))
		const warned = warn.mock.calls.map(([text]) => String(text).replace(LOAD_ERROR, '($1…)'))

		expect(addons.map(({ value }) => value)).toStrictEqual(['near'])
		expect(warned).toStrictEqual([
			'run:board: skipped theme add-on josh-theme-bare: it cannot be loaded (Cannot find…)',
		])
	})
})

// joshuafolkken/kit#9522: the names table lists the values it finds, from package names alone; the
// usage offers those that loaded.
describe('a board in a project that installs add-ons', () => {
	it('lists an installed value in the names table and the switcher, and draws it with its row and alias', async () => {
		const { names, values, defs, factory_of } = await board_in_project()

		expect(names.THEMES).toContain('misnamed')
		expect(values).toContain('fake')
		expect(values).not.toContain('misnamed')
		expect(defs.row_of('fake').intro).toBe(run_board_theme_addon_fixture.ADDON.def.intro)
		expect(defs.THEME_ALIASES.get('fake-alias')).toBe('fake')
		expect(factory_of('fake')).toBeTypeOf('function')
	})

	it('names an add-on’s board by its display name, else its value, and reads the display as its value', async () => {
		const { values, defs, display } = await board_in_project()

		expect(display.board_name_of('scoped')).toBe('josh-shown')
		expect(display.display_of('fake')).toBe('fake')
		expect(defs.THEME_ALIASES.get('shown')).toBe('scoped')
		expect(values).not.toContain('clash')
	})

	it('offers in the run:board and board:replay usage only the add-ons that loaded', async () => {
		await board_in_project()
		const { run_board_cli } = await import('#scripts/run/board/run-board-cli')
		const { run_board_replay } = await import('#scripts/run/board/run-board-replay')
		const listed = `[--theme ${KIT_THEMES.join('|')}|fake|scoped]`

		expect(run_board_cli.USAGE).toContain(listed)
		expect(run_board_replay.USAGE).toContain(listed)
	})
})
