import { utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { lane_registry } from '#scripts/lane/lane-registry'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_cache } from './lane-cache'
import { lane_cache_run } from './lane-cache-run'

const make_directory = temporary_directory('suite')
const LOCKFILE = 'pnpm-lock.yaml'
const MAIN_ROOT = '/repository/main'
const LANE_ROOT = '/repository/.kit-lanes/2060'
const CACHE_FILE = '.eslintcache'
const RESULT = 42

const sync_cache = vi.spyOn(lane_cache, 'sync_cache')
const main_repository_root = vi.spyOn(lane_registry, 'main_repository_root')

beforeEach(() => {
	main_repository_root.mockResolvedValue(MAIN_ROOT)
})

async function successful_work(): Promise<number> {
	return RESULT
}

describe('lane_cache_run.run without a repository root', () => {
	it('runs the tool without cache sharing when the main root cannot be resolved', async () => {
		const work = vi.fn(successful_work)

		main_repository_root.mockRejectedValueOnce(new Error('not a git worktree'))

		await expect(lane_cache_run.run(CACHE_FILE, work, LANE_ROOT)).resolves.toBe(RESULT)
		expect(work).toHaveBeenCalledOnce()
		expect(sync_cache).not.toHaveBeenCalled()
	})
})

describe('lane_cache_run.run', () => {
	it('refreshes before the tool and publishes immediately afterwards', async () => {
		const work = vi.fn(async function observed_work(): Promise<number> {
			expect(sync_cache).toHaveBeenLastCalledWith(MAIN_ROOT, LANE_ROOT, CACHE_FILE)

			return RESULT
		})

		await expect(lane_cache_run.run(CACHE_FILE, work, LANE_ROOT)).resolves.toBe(RESULT)
		expect(sync_cache.mock.calls).toEqual([
			[MAIN_ROOT, LANE_ROOT, CACHE_FILE],
			[LANE_ROOT, MAIN_ROOT, CACHE_FILE],
		])
	})

	it('publishes a completed cache when the tool throws', async () => {
		const failure = new Error('tool failed')

		await expect(
			lane_cache_run.run(
				CACHE_FILE,
				async function fail_tool(): Promise<never> {
					throw failure
				},
				LANE_ROOT,
			),
		).rejects.toBe(failure)
		expect(sync_cache).toHaveBeenLastCalledWith(LANE_ROOT, MAIN_ROOT, CACHE_FILE)
	})

	it('refreshes and publishes again on every invocation', async () => {
		await lane_cache_run.run(CACHE_FILE, successful_work, LANE_ROOT)
		await lane_cache_run.run(CACHE_FILE, successful_work, LANE_ROOT)

		expect(sync_cache).toHaveBeenCalledTimes(4)
	})
})

// joshuafolkken/kit#10099: a lane on other dependencies keeps its own cache — main's would overwrite
// it, and its own would overwrite main's.
function lane_on_lockfile(content: string): string {
	const root = make_directory('lane-cache-run-lockfile-')

	writeFileSync(path.join(root, LOCKFILE), content)

	return root
}

describe('lane_cache_run.run across lockfiles', () => {
	it('shares nothing from a lane whose lockfile differs from main', async () => {
		main_repository_root.mockResolvedValue(lane_on_lockfile('main dependencies'))

		await lane_cache_run.run(CACHE_FILE, successful_work, lane_on_lockfile('bumped dependencies'))

		expect(sync_cache).not.toHaveBeenCalled()
	})

	it('shares both ways from a lane whose lockfile matches main', async () => {
		const dependencies = 'same dependencies'
		const main_root = lane_on_lockfile(dependencies)
		const lane_root = lane_on_lockfile(dependencies)

		main_repository_root.mockResolvedValue(main_root)
		await lane_cache_run.run(CACHE_FILE, successful_work, lane_root)

		expect(sync_cache.mock.calls).toEqual([
			[main_root, lane_root, CACHE_FILE],
			[lane_root, main_root, CACHE_FILE],
		])
	})
})

describe('lane_cache_run.run when main changes its dependencies', () => {
	it('publishes nothing when main takes a dependency bump during the run', async () => {
		const dependencies = 'before the bump'
		const main_root = lane_on_lockfile(dependencies)
		const lane_root = lane_on_lockfile(dependencies)

		main_repository_root.mockResolvedValue(main_root)
		await lane_cache_run.run(
			CACHE_FILE,
			async function bump_main(): Promise<number> {
				writeFileSync(path.join(main_root, LOCKFILE), 'after the bump')

				return RESULT
			},
			lane_root,
		)

		expect(sync_cache.mock.calls).toEqual([[main_root, lane_root, CACHE_FILE]])
	})

	it('copies no main cache written before main’s lockfile', async () => {
		const main_root = lane_on_lockfile('bumped')
		const lane_root = lane_on_lockfile('bumped')

		writeFileSync(path.join(main_root, CACHE_FILE), '[]')
		utimesSync(path.join(main_root, CACHE_FILE), new Date(0), new Date(0))
		main_repository_root.mockResolvedValue(main_root)
		await lane_cache_run.run(CACHE_FILE, successful_work, lane_root)

		expect(sync_cache.mock.calls).toEqual([[lane_root, main_root, CACHE_FILE]])
	})
})

describe('lane_cache_run.run in the main checkout', () => {
	it('does no cache I/O in the main checkout', async () => {
		await expect(
			lane_cache_run.run(
				CACHE_FILE,
				async function main_work(): Promise<number> {
					return RESULT
				},
				MAIN_ROOT,
			),
		).resolves.toBe(RESULT)
		expect(sync_cache).not.toHaveBeenCalled()
	})
})
