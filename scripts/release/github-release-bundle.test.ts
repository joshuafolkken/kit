import { spawnSync } from 'node:child_process'
import { readdirSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { github_release_bundle } from './github-release-bundle'

const BUNDLE_NAME = 'github-release.mjs'
const BUILD_TIMEOUT_MS = 60_000
const SCRIPT_NAME = 'github-release-bundle.ts'
const ARGV_PREFIX = ['node', SCRIPT_NAME]
const SCRIPT = fileURLToPath(new URL(SCRIPT_NAME, import.meta.url))
const USAGE_TEXT = 'josh release:bundle <out-file>'

// The real path: the CLI's main guard compares `argv[1]` with the bundle's own resolved location,
// and macOS hands out a temporary directory behind the `/var` → `/private/var` link.
const directory = realpathSync(temporary_directory('suite')('release-bundle-'))
const bundle_path = path.join(directory, BUNDLE_NAME)

beforeAll(async () => {
	await github_release_bundle.bundle(bundle_path)
}, BUILD_TIMEOUT_MS)

describe('github_release_bundle.bundle', () => {
	it('writes one file and nothing beside it', () => {
		expect(readdirSync(directory)).toEqual([BUNDLE_NAME])
	})

	// Run from an empty directory with plain node: create-release has no node_modules and no tsx.
	it('runs under plain node with no node_modules and answers --help without publishing', () => {
		const result = spawnSync(process.execPath, [bundle_path, '--help'], {
			cwd: directory,
			encoding: 'utf8',
			env: { PATH: process.env['PATH'] },
		})

		expect(result.stderr).toBe('')
		expect(result.status).toBe(0)
		expect(result.stdout).toContain('release:github')
	})
})

describe('github_release_bundle.run_argv', () => {
	it.each([[[]], [['--verbose']], [['a.mjs', 'b.mjs']]])(
		'refuses %j with the usage line',
		async (argv) => {
			const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)

			await expect(github_release_bundle.run_argv([...ARGV_PREFIX, ...argv])).resolves.toBe(1)
			expect(info).toHaveBeenCalledWith(expect.stringContaining(USAGE_TEXT))
			info.mockRestore()
		},
	)

	it('answers --help with exit 0', async () => {
		const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)

		await expect(github_release_bundle.run_argv([...ARGV_PREFIX, '--help'])).resolves.toBe(0)
		info.mockRestore()
	})
})

// `josh release:bundle` runs this file as a script, so its exit code is the one the CLI sets.
describe('josh release:bundle as a script', () => {
	it.each([
		[['--help'], 0],
		[['a.mjs', 'b.mjs'], 1],
	])('exits %j with %i', (argv, status) => {
		const result = spawnSync(process.execPath, [realpathSync(SCRIPT), ...argv], {
			encoding: 'utf8',
		})

		expect(result.status).toBe(status)
		expect(result.stdout).toContain(USAGE_TEXT)
	})
})
