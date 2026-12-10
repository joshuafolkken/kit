import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { theme_build } from './theme-build'

// `theme:build` bundles a theme repository's `src/` into the one `dist/index.js` its `exports` names,
// leaving `@joshuafolkken/kit/theme` an import: the host redirects it to its own copy. The repository
// here links a stand-in kit whose `./theme` is a marker, so the built file loading it shows the
// import stayed external.

const make_directory = temporary_directory()
const KIT_MARKER = 'stand-in kit'
const BUILD_TIMEOUT = 30_000
const MANIFEST = 'package.json'
const PREFIX = 'theme-build-'

function write(root: string, relative: string, text: string): void {
	mkdirSync(path.dirname(path.join(root, relative)), { recursive: true })
	writeFileSync(path.join(root, relative), text)
}

// A stand-in kit under the repository's `node_modules`, exporting `./theme` as the marker.
function write_kit(root: string): void {
	const kit = path.join('node_modules', '@joshuafolkken', 'kit')

	write(
		root,
		path.join(kit, MANIFEST),
		JSON.stringify({
			name: '@joshuafolkken/kit',
			type: 'module',
			exports: { './theme': './theme.js' },
		}),
	)
	write(
		root,
		path.join(kit, 'theme.js'),
		`export const run_board_theme_addon_api = '${KIT_MARKER}'\n`,
	)
}

// A two-file theme: `index.ts` imports its ink from `ink.ts`, extensionless, and kit's API by name.
function theme_repository(): string {
	const root = make_directory(PREFIX)

	write(root, MANIFEST, JSON.stringify({ name: 'josh-theme-probe', type: 'module' }))
	write_kit(root)
	write(root, 'src/ink.ts', "const INK: string = '200;200;200'\n\nexport { INK }\n")
	write(
		root,
		'src/index.ts',
		[
			"import { run_board_theme_addon_api } from '@joshuafolkken/kit/theme'",
			"import { INK } from './ink'",
			'',
			"const ADDON = { value: 'probe', ink: INK, api: run_board_theme_addon_api }",
			'',
			'export { ADDON }',
			'',
		].join('\n'),
	)

	return root
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('theme_build.main', () => {
	it(
		'bundles every source into the one dist/index.js',
		async () => {
			const root = theme_repository()

			vi.spyOn(console, 'info').mockImplementation(vi.fn())

			expect(await theme_build.main([], root)).toBe(0)
			expect(readdirSync(path.join(root, 'dist'))).toStrictEqual(['index.js'])
			expect(readFileSync(path.join(root, 'dist', 'index.js'), 'utf8')).not.toMatch(/\.\/ink/u)
		},
		BUILD_TIMEOUT,
	)

	it(
		'keeps the kit import external, so the built ADDON loads kit from the importing install',
		async () => {
			const root = theme_repository()

			vi.spyOn(console, 'info').mockImplementation(vi.fn())
			await theme_build.main([], root)
			const built: unknown = await import(pathToFileURL(path.join(root, 'dist', 'index.js')).href)

			expect(built).toHaveProperty('ADDON', {
				value: 'probe',
				ink: '200;200;200',
				api: KIT_MARKER,
			})
		},
		BUILD_TIMEOUT,
	)

	it('prints the usage and fails on an unknown flag', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(vi.fn())

		expect(await theme_build.main(['--bogus'], make_directory(PREFIX))).toBe(1)
		expect(error).toHaveBeenCalledWith('usage: josh theme:build [--watch]')
	})
})
