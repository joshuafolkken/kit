import { readFileSync } from 'node:fs'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeAll, describe, expect, it } from 'vitest'
import { build_library, library_paths } from './build-library'
import { library_consumer_fixture } from './library-consumer-fixture'

// A theme add-on imports kit by package name: `./theme` for the API, `./theme/testing` for its
// tests (`docs/board-theme-authoring.md`). The API carries no I/O; the testing entry leaves vitest
// to the add-on's own install.
const API = 'theme'
const TESTING = 'theme/testing'
const BUILD_TIMEOUT = 120_000
const TYPE_CHECK_TIMEOUT = 60_000
const API_TYPES = ['ThemeAddon', 'ThemeAddonDefinition', 'Sound', 'Palette']
const SOUND_HELPERS = ['beep', 'hiss', 'one', 'rest']

const make_directory = temporary_directory('suite')

function compiled(name: string): { js: string; dts: string } {
	const { outfile, dts_file } = library_paths(name)

	return { js: readFileSync(outfile, 'utf8'), dts: readFileSync(dts_file, 'utf8') }
}

beforeAll(async () => {
	await Promise.all([build_library(API), build_library(TESTING)])
}, BUILD_TIMEOUT)

describe('build_library theme — compiled output', () => {
	it.each([API, TESTING])(
		'writes dist/%s/index.{js,d.ts} with no #scripts/* import left',
		(name) => {
			const { js, dts } = compiled(name)

			expect(js).not.toContain('#scripts/')
			expect(dts).not.toContain('#scripts/')
		},
	)

	it('bundles an API that imports no node built-in', () => {
		expect(compiled(API).js).not.toMatch(/["']node:/u)
	})

	it('keeps vitest external in the testing entry', () => {
		expect(compiled(TESTING).js).toMatch(/from ["']vitest["']/u)
	})
})

describe('build_library theme — imported by package name', () => {
	it('loads the API object with its sound helpers under plain node', () => {
		const consumer = library_consumer_fixture.link_consumer(make_directory('theme-js-'))
		const surface = library_consumer_fixture.runtime_surface(consumer, API)

		expect(Object.keys(surface)).toStrictEqual(['run_board_theme_addon_api'])
		expect(surface['run_board_theme_addon_api']).toStrictEqual(
			expect.arrayContaining(SOUND_HELPERS),
		)
	})

	it('loads the testing object with its motion suite under plain node', () => {
		const consumer = library_consumer_fixture.link_consumer(make_directory('testing-js-'))
		const surface = library_consumer_fixture.runtime_surface(consumer, TESTING)

		expect(Object.keys(surface)).toStrictEqual(['run_board_theme_addon_testing'])
		expect(surface['run_board_theme_addon_testing']).toContain('motion_suite')
	})
})

describe('build_library theme — type-checked by package name', () => {
	it(
		'type-checks the add-on types from the API entry',
		() => {
			const consumer = library_consumer_fixture.link_consumer(make_directory('theme-dts-'))
			const { diagnostics, exports } = library_consumer_fixture.declared_surface(
				consumer,
				API,
				API_TYPES,
			)

			expect(diagnostics).toStrictEqual([])
			expect(exports).toStrictEqual(expect.arrayContaining(['run_board_theme_addon_api']))
		},
		TYPE_CHECK_TIMEOUT,
	)

	it(
		'type-checks the testing entry’s key types',
		() => {
			const consumer = library_consumer_fixture.link_consumer(make_directory('testing-dts-'))
			const { diagnostics, exports } = library_consumer_fixture.declared_surface(
				consumer,
				TESTING,
				['DemoKey', 'PlayedKey'],
			)

			expect(diagnostics).toStrictEqual([])
			expect(exports).toContain('run_board_theme_addon_testing')
		},
		TYPE_CHECK_TIMEOUT,
	)
})
