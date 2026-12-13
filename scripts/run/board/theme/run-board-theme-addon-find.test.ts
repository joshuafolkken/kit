import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_theme_addon_find } from './run-board-theme-addon-find'

// The theme add-on packages a project installs, found by their names in its package.json alone, then the
// theme repositories beside it.

const { addons_in, find, nearest_root, skipped_text } = run_board_theme_addon_find
const create_directory = temporary_directory()
const KIT: ReadonlyMap<string, string> = new Map([
	['wopr', 'wopr'],
	['rk800', 'rk800'],
	['dbh', 'rk800'],
])
const ALPHA = 'josh-theme-alpha'
const SCOPED_ALPHA = '@acme/josh-theme-alpha'
const ROOT = '/project'
const MANIFEST = 'package.json'
const BETA = 'josh-theme-beta'
// Write and search but no listing: the directory's entries are reached, never read.
const NO_LISTING = 0o333
const FULL_ACCESS = 0o755

// `manifest` written as the package.json of `directory`, created first.
function written(directory: string, manifest: string): string {
	mkdirSync(directory, { recursive: true })
	writeFileSync(path.join(directory, MANIFEST), manifest)

	return directory
}

// A project holding `manifest`, alone in a parent of its own, so no other test's directory sits beside it.
function project_of(manifest: string): string {
	return written(path.join(create_directory('josh-addon-find-'), 'project'), manifest)
}

// A theme repository named `name` beside `root`, its own package named the same.
function sibling_of(root: string, name: string): string {
	return written(path.join(path.dirname(root), name), JSON.stringify({ name }))
}

describe('run_board_theme_addon_find.addons_in', () => {
	it('takes plain and scoped josh-theme- packages, dependencies first, by the value their name gives', () => {
		const manifest = {
			dependencies: { [ALPHA]: '1', zod: '4' },
			devDependencies: { '@acme/josh-theme-beta': '1', [ALPHA]: '1' },
		}

		expect(addons_in(manifest, ROOT)).toStrictEqual([
			{ package_name: ALPHA, value: 'alpha', root: ROOT },
			{ package_name: '@acme/josh-theme-beta', value: 'beta', root: ROOT },
		])
	})

	it('takes the project itself first where its own name is an add-on’s', () => {
		const own = '@acme/josh-theme-own'

		expect(addons_in({ name: own, dependencies: { [ALPHA]: '1' } }, ROOT)).toStrictEqual([
			{ package_name: own, value: 'own', root: ROOT },
			{ package_name: ALPHA, value: 'alpha', root: ROOT },
		])
	})

	it('takes no project whose own name is not an add-on’s', () => {
		expect(
			addons_in({ name: '@joshuafolkken/kit', dependencies: { [ALPHA]: '1' } }, ROOT),
		).toStrictEqual([{ package_name: ALPHA, value: 'alpha', root: ROOT }])
	})

	it.each(['josh-theme-', 'josh-theme-Upper', 'my-josh-theme-x', '@a/b/josh-theme-x'])(
		'takes no package named %s',
		(name) => {
			expect(addons_in({ dependencies: { [name]: '1' } }, ROOT)).toStrictEqual([])
		},
	)

	it.each([undefined, [], { dependencies: [] }])('finds none in a manifest of %j', (manifest) => {
		expect(addons_in(manifest, ROOT)).toStrictEqual([])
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
			kept: [{ package_name: ALPHA, value: 'alpha', root }],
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
		const root = path.join(create_directory('josh-addon-find-bare-'), 'project')

		mkdirSync(root)

		expect(find(KIT, root)).toStrictEqual({ root, kept: [], skipped: [] })
	})
})

// joshuafolkken/kit#9621: an add-on whose value is one of kit's aliases is left out like one whose value
// is kit's own, its warning naming the alias and the theme it names.
describe('run_board_theme_addon_find.find against kit’s aliases', () => {
	it('leaves out a package whose value is kit’s alias, naming the alias and its theme', () => {
		const root = project_of(
			JSON.stringify({ dependencies: { 'josh-theme-dbh': '1', [ALPHA]: '1' } }),
		)
		const { kept, skipped } = find(KIT, root)

		expect(kept).toStrictEqual([{ package_name: ALPHA, value: 'alpha', root }])
		expect(skipped.map((skip) => skipped_text(skip))).toStrictEqual([
			'run:board: skipped theme add-on josh-theme-dbh: the theme "dbh" is kit\'s alias for "rk800"',
		])
	})
})

// joshuafolkken/kit#9615: a blank JOSH_BOARD_THEME_ROOT, as `.env.example` ships it, is no value, and a
// relative one is read against the working directory, never handed on as given.
describe('run_board_theme_addon_find.find under JOSH_BOARD_THEME_ROOT', () => {
	afterEach(() => {
		vi.unstubAllEnvs()
	})

	it('takes a blank value as none, finding the nearest project up from the working directory', () => {
		vi.stubEnv(run_board_theme_addon_find.ROOT_ENV, '')

		expect(find(KIT).root).toBe(nearest_root(process.cwd()))
	})

	it('reads a relative value against the working directory', () => {
		const relative = 'no-such-project'

		vi.stubEnv(run_board_theme_addon_find.ROOT_ENV, relative)

		expect(find(KIT).root).toBe(path.resolve(relative))
	})
})

describe('run_board_theme_addon_find.find beside the project', () => {
	it('finds each josh-theme- repository beside the project, by name, each imported from its own', () => {
		const root = project_of('{}')
		const beta = sibling_of(root, BETA)
		const alpha = sibling_of(root, ALPHA)

		expect(find(KIT, root).kept).toStrictEqual([
			{ package_name: ALPHA, value: 'alpha', root: alpha },
			{ package_name: BETA, value: 'beta', root: beta },
		])
	})

	it('leaves out the project’s own directory, found once by its own name', () => {
		const root = written(
			path.join(create_directory('josh-addon-find-own-'), ALPHA),
			JSON.stringify({ name: ALPHA }),
		)

		expect(find(KIT, root)).toStrictEqual({
			root,
			kept: [{ package_name: ALPHA, value: 'alpha', root }],
			skipped: [],
		})
	})

	it('ignores a directory of another name and a file of a theme’s name', () => {
		const root = project_of('{}')
		const parent = path.dirname(root)

		sibling_of(root, 'other-theme-alpha')
		writeFileSync(path.join(parent, 'josh-theme-file'), '')

		expect(find(KIT, root).kept).toStrictEqual([])
	})
})

describe('run_board_theme_addon_find.find beside the project, against what the project installs', () => {
	it('keeps the installed dependency over a repository beside the project of the same value', () => {
		const root = project_of(JSON.stringify({ dependencies: { [SCOPED_ALPHA]: '1' } }))

		sibling_of(root, ALPHA)

		expect(find(KIT, root)).toStrictEqual({
			root,
			kept: [{ package_name: SCOPED_ALPHA, value: 'alpha', root }],
			skipped: [{ package_name: ALPHA, reason: `the theme "alpha" is taken by ${SCOPED_ALPHA}` }],
		})
	})

	it('finds a repository the project installs by a link to it once, as the project’s dependency', () => {
		const root = project_of(
			JSON.stringify({ devDependencies: { [ALPHA]: 'link:../josh-theme-alpha' } }),
		)
		const sibling = sibling_of(root, ALPHA)

		mkdirSync(path.join(root, 'node_modules'))
		symlinkSync(sibling, path.join(root, 'node_modules', ALPHA))

		expect(find(KIT, root)).toStrictEqual({
			root,
			kept: [{ package_name: ALPHA, value: 'alpha', root }],
			skipped: [],
		})
	})
})

describe('run_board_theme_addon_find.find beside a project whose parent cannot be read', () => {
	it('finds none beside a project whose parent cannot be listed, the project’s own still found', () => {
		const root = project_of(JSON.stringify({ name: BETA }))
		const parent = path.dirname(root)

		sibling_of(root, ALPHA)
		chmodSync(parent, NO_LISTING)

		try {
			expect(find(KIT, root).kept).toStrictEqual([{ package_name: BETA, value: 'beta', root }])
		} finally {
			chmodSync(parent, FULL_ACCESS)
		}
	})

	it('finds none beside a project whose parent is gone', () => {
		const root = path.join(create_directory('josh-addon-find-gone-'), 'missing', 'project')

		expect(find(KIT, root)).toStrictEqual({ root, kept: [], skipped: [] })
	})
})

// A main checkout `main` beside a theme repository, and a linked worktree of it elsewhere whose `.git`
// file and `commondir` lead back to `main`'s `.git`.
function worktree_of_main(): { main: string; worktree: string; alpha: string } {
	const main = project_of('{}')
	const alpha = sibling_of(main, ALPHA)
	const git_directory = path.join(main, '.git', 'worktrees', 'wt')
	const worktree = written(path.join(create_directory('josh-addon-find-wt-'), 'wt'), '{}')

	mkdirSync(git_directory, { recursive: true })
	writeFileSync(path.join(git_directory, 'commondir'), '../..\n')
	writeFileSync(path.join(worktree, '.git'), `gitdir: ${git_directory}\n`)
	sibling_of(worktree, BETA)

	return { main, worktree, alpha }
}

describe('run_board_theme_addon_find.find in a git checkout', () => {
	it('looks beside the main checkout from a linked worktree, not beside the worktree', () => {
		const { worktree, alpha } = worktree_of_main()

		expect(find(KIT, worktree).kept).toStrictEqual([
			{ package_name: ALPHA, value: 'alpha', root: alpha },
		])
	})

	it('looks beside the checkout itself where its .git is a directory', () => {
		const root = project_of('{}')
		const alpha = sibling_of(root, ALPHA)

		mkdirSync(path.join(root, '.git'))

		expect(find(KIT, root).kept).toStrictEqual([
			{ package_name: ALPHA, value: 'alpha', root: alpha },
		])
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
