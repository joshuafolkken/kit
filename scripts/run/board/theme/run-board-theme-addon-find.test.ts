import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { run_board_theme_addon_find } from './run-board-theme-addon-find'

// The theme add-on packages a project installs, found by their names in its package.json alone.

const { addons_in, find, nearest_root, skipped_text } = run_board_theme_addon_find
const create_directory = temporary_directory()
const KIT = ['wopr', 'ghost']
const ALPHA = 'josh-theme-alpha'
const SCOPED_ALPHA = '@acme/josh-theme-alpha'

// A project whose package.json holds `manifest`.
function project_of(manifest: string): string {
	const root = create_directory('josh-addon-find-')

	writeFileSync(path.join(root, 'package.json'), manifest)

	return root
}

describe('run_board_theme_addon_find.addons_in', () => {
	it('takes plain and scoped josh-theme- packages, dependencies first, by the value their name gives', () => {
		const manifest = {
			dependencies: { [ALPHA]: '1', zod: '4' },
			devDependencies: { '@acme/josh-theme-beta': '1', [ALPHA]: '1' },
		}

		expect(addons_in(manifest)).toStrictEqual([
			{ package_name: ALPHA, value: 'alpha' },
			{ package_name: '@acme/josh-theme-beta', value: 'beta' },
		])
	})

	it('takes the project itself first where its own name is an add-on’s', () => {
		const own = '@acme/josh-theme-own'

		expect(addons_in({ name: own, dependencies: { [ALPHA]: '1' } })).toStrictEqual([
			{ package_name: own, value: 'own' },
			{ package_name: ALPHA, value: 'alpha' },
		])
	})

	it('takes no project whose own name is not an add-on’s', () => {
		expect(addons_in({ name: '@joshuafolkken/kit', dependencies: { [ALPHA]: '1' } })).toStrictEqual(
			[{ package_name: ALPHA, value: 'alpha' }],
		)
	})

	it.each(['josh-theme-', 'josh-theme-Upper', 'my-josh-theme-x', '@a/b/josh-theme-x'])(
		'takes no package named %s',
		(name) => {
			expect(addons_in({ dependencies: { [name]: '1' } })).toStrictEqual([])
		},
	)

	it.each([undefined, [], { dependencies: [] }])('finds none in a manifest of %j', (manifest) => {
		expect(addons_in(manifest)).toStrictEqual([])
	})
})

describe('run_board_theme_addon_find.find', () => {
	it('leaves out a package whose value is kit’s own, and one whose value an earlier package took', () => {
		const root = project_of(
			JSON.stringify({
				dependencies: { 'josh-theme-wopr': '1', [ALPHA]: '1' },
				devDependencies: { [SCOPED_ALPHA]: '1' },
			}),
		)

		expect(find(KIT, root)).toStrictEqual({
			root,
			kept: [{ package_name: ALPHA, value: 'alpha' }],
			skipped: [
				{ package_name: 'josh-theme-wopr', reason: 'the theme "wopr" is kit\'s own' },
				{
					package_name: SCOPED_ALPHA,
					reason: 'the theme "alpha" is taken by josh-theme-alpha',
				},
			],
		})
	})

	it('finds none in a package.json it cannot parse', () => {
		const root = project_of('{')

		expect(find(KIT, root)).toStrictEqual({ root, kept: [], skipped: [] })
	})

	it('finds none in a project with no package.json', () => {
		const root = create_directory('josh-addon-find-bare-')

		expect(find(KIT, root)).toStrictEqual({ root, kept: [], skipped: [] })
	})
})

describe('run_board_theme_addon_find.nearest_root', () => {
	it('walks up to the nearest directory holding a package.json', () => {
		const root = project_of('{}')
		const deep = path.join(root, 'a', 'b')

		mkdirSync(deep, { recursive: true })

		expect(nearest_root(deep)).toBe(root)
	})

	it('finds none where no directory up to the filesystem’s root holds one', () => {
		const { root } = path.parse(process.cwd())

		expect(nearest_root(root)).toBeUndefined()
	})
})

describe('run_board_theme_addon_find.skipped_text', () => {
	it('names the package and why it was left out', () => {
		expect(skipped_text({ package_name: 'josh-theme-x', reason: 'it broke' })).toBe(
			'run:board: skipped theme add-on josh-theme-x: it broke',
		)
	})
})
