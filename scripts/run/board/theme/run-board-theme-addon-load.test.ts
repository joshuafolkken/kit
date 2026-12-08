import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ThemeAddon } from './addon/run-board-theme-addon-api'
import { run_board_theme_ghost_addon } from './ghost/run-board-theme-ghost-addon'
import { run_board_theme_addon_find } from './run-board-theme-addon-find'
import { run_board_theme_addon_load } from './run-board-theme-addon-load'
import type { run_board_theme_defs } from './run-board-theme-defs'
import { run_board_theme_names } from './run-board-theme-names'
import type { run_board_theme_registry } from './run-board-theme-registry'

// The theme add-ons loaded before the board's first frame: kit's own, then each package a project
// installs, read from a fake project in a temporary directory — its packages written straight into its
// `node_modules`, nothing installed. Each fake package's `ADDON` is built by `FIXTURE` from the ghost
// add-on under its own value.

const { ADDONS, load } = run_board_theme_addon_load
const { KIT_THEMES } = run_board_theme_names
const { find: find_addons } = run_board_theme_addon_find
// A load failure's message, which names the platform's resolver, cut to its first words.
const LOAD_ERROR = /\((Cannot find)[^)]*\)$/u
const create_directory = temporary_directory('suite')
const FIXTURE = 'josh_theme_fixture'
const MANIFEST = 'package.json'
// Each fake package by name: the body of its `index.js`, or none for one declared but never installed.
const PACKAGES: ReadonlyArray<readonly [string, string | undefined]> = [
	['josh-theme-fake', `export const ADDON = globalThis.${FIXTURE}('fake')`],
	['@scope/josh-theme-scoped', `export const ADDON = globalThis.${FIXTURE}('scoped')`],
	['josh-theme-broken', 'export const NOT_AN_ADDON = 1'],
	['josh-theme-future', `export const ADDON = { ...globalThis.${FIXTURE}('future'), api: 2 }`],
	['josh-theme-misnamed', `export const ADDON = globalThis.${FIXTURE}('other')`],
	['josh-theme-missing', undefined],
	['josh-theme-wopr', `export const ADDON = globalThis.${FIXTURE}('wopr')`],
	['@other/josh-theme-fake', `export const ADDON = globalThis.${FIXTURE}('fake')`],
]

// The ghost add-on under `value`, with an alias of its own.
function fixture(value: string): ThemeAddon<string> {
	return { ...run_board_theme_ghost_addon.ADDON, value, aliases: [`${value}-alias`] }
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

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
})

describe('run_board_theme_addon_load.ADDONS', () => {
	it('holds the ghost add-on once loaded', () => {
		expect(ADDONS).toStrictEqual([run_board_theme_ghost_addon.ADDON])
	})

	it('loads an add-on for every add-on value the names table lists', () => {
		const values = ADDONS.map(({ value }) => value)

		expect(run_board_theme_names.THEMES.slice(-values.length)).toStrictEqual(values)
	})
})

// The warnings `load` gave for the fake project, and the values it loaded.
// in the order the imports settle, so held as a set.
async function loaded_from_project(): Promise<{ values: Array<string>; warned: Set<string> }> {
	const warn = vi.spyOn(console, 'warn').mockReturnValue()
	const addons = await load(find_addons(KIT_THEMES, ROOT))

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
	factory_of: typeof run_board_theme_registry.factory_of
}> {
	vi.stubEnv(run_board_theme_addon_find.ROOT_ENV, ROOT)
	vi.spyOn(console, 'warn').mockReturnValue()
	vi.resetModules()
	const names = await import('./run-board-theme-names')
	const run = await import('./run-board-theme-run')
	const defs = await import('./run-board-theme-defs')
	const registry = await import('./run-board-theme-registry')

	return {
		names: names.run_board_theme_names,
		values: run.run_board_theme_run.THEME_VALUES,
		defs: defs.run_board_theme_defs,
		factory_of: registry.run_board_theme_registry.factory_of,
	}
}

describe('run_board_theme_addon_load.load from a project', () => {
	it('loads kit’s own add-on, then each plain and scoped package that fits, in the order found', async () => {
		const { values } = await loaded_from_project()

		expect(values).toStrictEqual(['ghost', 'fake', 'scoped'])
	})

	it('warns of and skips each package it cannot draw, naming why', async () => {
		const { warned } = await loaded_from_project()
		const skipped = 'run:board: skipped theme add-on'

		expect(warned).toStrictEqual(
			new Set([
				`${skipped} josh-theme-wopr: the theme "wopr" is kit's own`,
				`${skipped} @other/josh-theme-fake: the theme "fake" is taken by josh-theme-fake`,
				`${skipped} josh-theme-broken: it exports no ADDON`,
				`${skipped} josh-theme-future: api 2 is not supported (this kit reads api 1)`,
				`${skipped} josh-theme-misnamed: its value "other" is not "misnamed", the name its package gives`,
				`${skipped} josh-theme-missing: it cannot be loaded (Cannot find…)`,
			]),
		)
	})
})

// joshuafolkken/kit#9522: the usage lists the values the names table finds, from package names alone.
describe('a board in a project that installs add-ons', () => {
	it('lists an installed value in the usage and the switcher, and draws it with its row and alias', async () => {
		const { names, values, defs, factory_of } = await board_in_project()

		expect(names.THEMES).toContain('misnamed')
		expect(values).toContain('fake')
		expect(values).not.toContain('misnamed')
		expect(defs.row_of('fake').name).toBe('josh-ghost')
		expect(defs.THEME_ALIASES.get('fake-alias')).toBe('fake')
		expect(factory_of('fake')).toBeTypeOf('function')
	})
})
