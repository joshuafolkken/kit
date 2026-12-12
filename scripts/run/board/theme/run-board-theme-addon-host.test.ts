import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it, vi } from 'vitest'
import { run_board_theme_addon_api } from './addon/run-board-theme-addon-api'
import { run_board_theme_addon_host } from './run-board-theme-addon-host'

// A theme add-on's imports of kit's entries reach the running kit: the terminal's host hands it the very
// module it runs, and the browser's bundle builds kit's own source in.

const { files, load, module_source, register, resolve, subpath_of } = run_board_theme_addon_host
const create_directory = temporary_directory('suite')
const THEME = '@joshuafolkken/kit/theme'
const HOST_URL = 'josh-kit-host:theme'
const RESOLVE_CONTEXT = { conditions: [], importAttributes: {}, parentURL: undefined }
const LOAD_CONTEXT = { conditions: [], format: undefined, importAttributes: {} }

describe('run_board_theme_addon_host.subpath_of', () => {
	it('names the theme entry', () => {
		expect(subpath_of(THEME)).toBe('theme')
	})

	it.each([
		'@joshuafolkken/kit/theme/testing',
		'@joshuafolkken/kit/version',
		'@joshuafolkken/kit',
		'@joshuafolkken/kitten/theme',
		'zod',
	])('names none for %s', (specifier) => {
		expect(subpath_of(specifier)).toBeUndefined()
	})
})

describe('run_board_theme_addon_host.resolve', () => {
	it('resolves the theme entry to the module made for it, without the next hook', () => {
		const next = vi.fn()

		expect(resolve(THEME, RESOLVE_CONTEXT, next)).toStrictEqual({
			url: HOST_URL,
			shortCircuit: true,
		})
		expect(next).not.toHaveBeenCalled()
	})

	it('hands any other specifier to the next hook', () => {
		const resolved = { url: 'file:///add-on/node_modules/zod/index.js' }
		const next = vi.fn().mockReturnValue(resolved)

		expect(resolve('zod', RESOLVE_CONTEXT, next)).toBe(resolved)
		expect(next).toHaveBeenCalledWith('zod', RESOLVE_CONTEXT)
	})
})

describe('run_board_theme_addon_host.load', () => {
	it('loads the module made for the theme entry', () => {
		expect(load(HOST_URL, LOAD_CONTEXT, vi.fn())).toStrictEqual({
			format: 'module',
			source: module_source('theme'),
			shortCircuit: true,
		})
	})

	it('hands any other URL to the next hook', () => {
		const loaded = { format: 'module', source: '' }
		const next = vi.fn().mockReturnValue(loaded)

		expect(load('file:///x.js', LOAD_CONTEXT, next)).toBe(loaded)
	})
})

describe('run_board_theme_addon_host.module_source', () => {
	it('exports each of the host module’s runtime exports by name', () => {
		expect(module_source('theme')).toContain(
			'export const run_board_theme_addon_api = host["run_board_theme_addon_api"]',
		)
	})
})

describe('run_board_theme_addon_host.files', () => {
	it('builds the theme entry from the source the host runs', () => {
		expect(files()).toStrictEqual(
			new Map([[THEME, path.join(import.meta.dirname, 'addon', 'run-board-theme-addon-api.ts')]]),
		)
	})
})

describe('run_board_theme_addon_host.register', () => {
	it('hands an add-on beside the project the module the host runs, the same instance', async () => {
		// Under `node_modules`, which the test runner leaves to Node, so Node resolves the import through
		// the host's hooks, as for an installed add-on; the runner would otherwise resolve it on its own.
		const file = path.join(create_directory('josh-addon-host-'), 'node_modules', 'index.mjs')

		mkdirSync(path.dirname(file))
		writeFileSync(file, `export { run_board_theme_addon_api as API } from '${THEME}'\n`)
		register()
		const module: unknown = await import(pathToFileURL(file).href)

		expect(module).toHaveProperty('API', run_board_theme_addon_api)
	})
})
