import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { constants } from 'node:module'
import path from 'node:path'
import { hook_bundle_stamp } from '#scripts/build/hook-bundle-stamp'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { josh_compile_cache } from './josh-compile-cache'

// Node's own `enableCompileCache` would turn the cache on for the test process itself, so each case
// stands in for it and only reads back the directory it was handed.
const { enable_mock } = vi.hoisted(() => ({ enable_mock: vi.fn() }))

vi.mock(import('node:module'), async (original) => ({
	...(await original()),
	enableCompileCache: enable_mock,
}))

const make_directory = temporary_directory()
const { ALREADY_ENABLED, ENABLED, FAILED } = constants.compileCacheStatus
const OTHER_BUILD = 'old-build'
const ID_PATTERN = /^[\da-f]{16}$/u

afterEach(() => {
	enable_mock.mockReset()
})

// A kit checkout whose `dist/` carries both stamps the build id is read from.
function built_package(): string {
	const directory = make_directory('josh-compile-cache-')

	for (const parent of ['dist', path.join('dist', 'commands')]) {
		mkdirSync(path.join(directory, parent), { recursive: true })
		writeFileSync(path.join(directory, parent, hook_bundle_stamp.STAMP_NAME), parent)
	}

	return directory
}

function enabled_as(status: number): void {
	enable_mock.mockReturnValue({ status })
}

// The directory this launch's build was enabled in.
function enabled_directory(): string {
	const [directory] = enable_mock.mock.calls.at(-1) ?? []

	return String(directory)
}

describe('josh_compile_cache.cache_root', () => {
	it('sits in the project’s own node_modules/.cache', () => {
		const root = path.join(path.sep, 'repo')

		expect(josh_compile_cache.cache_root(root)).toBe(
			path.join(root, 'node_modules', '.cache', 'kit-josh-compile'),
		)
	})

	it('finds the project above an installed package’s own directory', () => {
		const project = path.join(path.sep, 'repo')
		const installed = path.join(project, 'node_modules', '@scope', 'kit')

		expect(josh_compile_cache.cache_root(installed)).toBe(josh_compile_cache.cache_root(project))
	})
})

describe('josh_compile_cache.enable', () => {
	it('enables nothing where the build stamps cannot be read', () => {
		josh_compile_cache.enable(make_directory('josh-compile-cache-bare-'))

		expect(enable_mock).not.toHaveBeenCalled()
	})

	it('enables a directory named after the build, the same one for the same build', () => {
		const directory = built_package()

		enabled_as(ENABLED)
		josh_compile_cache.enable(directory)
		const first = enabled_directory()

		josh_compile_cache.enable(directory)

		expect(path.dirname(first)).toBe(josh_compile_cache.cache_root(directory))
		expect(path.basename(first)).toMatch(ID_PATTERN)
		expect(enabled_directory()).toBe(first)
	})
})

describe('josh_compile_cache.enable — the other builds’ directories', () => {
	it('deletes every other build’s directory once its own is enabled', async () => {
		const directory = built_package()
		const other = path.join(josh_compile_cache.cache_root(directory), OTHER_BUILD)

		mkdirSync(other, { recursive: true })
		enabled_as(ENABLED)
		josh_compile_cache.enable(directory)

		await vi.waitFor(() => {
			expect(existsSync(other)).toBe(false)
		})
	})

	it.each([ALREADY_ENABLED, FAILED])('deletes nothing when the status is %i', async (status) => {
		const directory = built_package()
		const other = path.join(josh_compile_cache.cache_root(directory), OTHER_BUILD)

		mkdirSync(other, { recursive: true })
		enabled_as(status)
		josh_compile_cache.enable(directory)
		await new Promise((resolve) => setImmediate(resolve))

		expect(existsSync(other)).toBe(true)
	})

	it('does not throw where the cache root cannot be read', () => {
		const directory = built_package()
		const root = josh_compile_cache.cache_root(directory)

		mkdirSync(path.dirname(root), { recursive: true })
		writeFileSync(root, 'not a directory')
		enabled_as(ENABLED)

		expect(() => {
			josh_compile_cache.enable(directory)
		}).not.toThrow()
	})
})

describe('josh_compile_cache.enable — the hooks’ cache', () => {
	it('keeps one directory per build: the old build’s and a pre-build entry go', async () => {
		const directory = built_package()
		const name = josh_compile_cache.HOOK_CACHE_NAME
		const root = josh_compile_cache.cache_root(directory, name)
		const stale = [path.join(root, OTHER_BUILD), path.join(root, 'legacy-entry')]

		mkdirSync(stale[0] ?? root, { recursive: true })
		writeFileSync(stale[1] ?? root, 'compiled')
		enabled_as(ENABLED)
		josh_compile_cache.enable(directory, name)

		await vi.waitFor(() => {
			expect(stale.map((entry) => existsSync(entry))).toStrictEqual([false, false])
		})
		expect(path.dirname(enabled_directory())).toBe(root)
	})
})
