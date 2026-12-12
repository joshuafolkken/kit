import { spawnSync } from 'node:child_process'
import { mkdirSync, symlinkSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { theme_new } from './theme-new'

// `josh init` over a repository `theme:new` wrote: kit's tooling lands without a clash, so the
// repository type-checks and lints clean. Init runs in process with no install; the repository links
// kit and the packages kit's tooling reads from kit's own install.

const paths_mock = vi.hoisted(() => ({ root: '', package_dir: '' }))

vi.mock('#scripts/init/init-paths', () => ({
	get PROJECT_ROOT(): string {
		return paths_mock.root
	},
	get PACKAGE_DIR(): string {
		return paths_mock.package_dir
	},
	package_path: (relative_path: string): string => path.join(paths_mock.package_dir, relative_path),
}))
vi.mock('execa', () => ({ execaSync: vi.fn() }))

const KIT_DIRECTORY = fileURLToPath(new URL('../../', import.meta.url))
const KIT_MODULES = path.join(KIT_DIRECTORY, 'node_modules')
// What the repository's own install would hold: kit, and what its tests and kit's configs import.
const LINKED = [
	'@types',
	'vitest',
	'@playwright',
	'@ianvs',
	'prettier-plugin-svelte',
	'prettier-plugin-tailwindcss',
]
const CHECK_TIMEOUT = 240_000
const make_directory = temporary_directory('suite')

function link_install(root: string): void {
	const scope = path.join(root, 'node_modules', '@joshuafolkken')

	mkdirSync(scope, { recursive: true })
	symlinkSync(KIT_DIRECTORY, path.join(scope, 'kit'), 'dir')

	for (const name of LINKED) {
		symlinkSync(path.join(KIT_MODULES, name), path.join(root, 'node_modules', name), 'dir')
	}
}

// Runs a kit-installed tool's entry under node in the repository; its exit status and output.
function run_tool(root: string, entry: string, arguments_: ReadonlyArray<string>): string {
	const result = spawnSync(process.execPath, [path.join(KIT_MODULES, entry), ...arguments_], {
		cwd: root,
		encoding: 'utf8',
	})

	return `${String(result.status)}\n${result.stdout}${result.stderr}`
}

beforeAll(async () => {
	paths_mock.package_dir = KIT_DIRECTORY
	paths_mock.root = path.join(make_directory('josh-theme-init-'), 'josh-theme-sample')
	theme_new.generate(paths_mock.root, theme_new.values_for('sample'))
	link_install(paths_mock.root)
	vi.spyOn(console, 'info').mockReturnValue()
	vi.spyOn(console, 'warn').mockReturnValue()
	const { main } = await import('#scripts/init/init')

	main(['--no-install'])
}, CHECK_TIMEOUT)

afterEach(() => {
	vi.restoreAllMocks()
})

describe('josh init over a theme:new repository', () => {
	it(
		'type-checks with no error',
		() => {
			expect(run_tool(paths_mock.root, 'typescript/bin/tsc', ['--noEmit'])).toBe('0\n')
		},
		CHECK_TIMEOUT,
	)

	it(
		'lints with no error',
		() => {
			expect(run_tool(paths_mock.root, 'eslint/bin/eslint.js', ['--quiet', '.'])).toBe('0\n')
		},
		CHECK_TIMEOUT,
	)

	it(
		'keeps the template’s sources in kit’s format',
		() => {
			expect(run_tool(paths_mock.root, 'prettier/bin/prettier.cjs', ['--check', 'src'])).toMatch(
				/^0\n/u,
			)
		},
		CHECK_TIMEOUT,
	)
})
