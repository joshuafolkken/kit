import { git_gh_api_path } from '#scripts/gh/git-gh-api-path'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ci_unit_durations_fetch } from './ci-unit-durations-fetch'

// `josh test:durations`: the runs read newest first, one at a time, until enough of them timed their
// unit files — a run whose unit shards did not all pass is passed over, and no run past the count is
// fetched.

const SUCCESS = 'success'
const SHARD = 'Unit Tests (1/1)'
const RUN_IDS = [11, 22, 33, 44]
const SKIPPED_RUN = 22
const LOG = ' ✓ |isolated| a.test.ts (2 tests) 12ms\n ✓ |pure| b.test.ts (1 test) 1.5s'

function jobs_of(run_id: number): string {
	const conclusion = run_id === SKIPPED_RUN ? 'skipped' : SUCCESS

	return JSON.stringify({ jobs: [{ id: run_id, name: SHARD, conclusion }] })
}

function answer(request_path: string): string {
	if (request_path.includes('/workflows/')) {
		return JSON.stringify({ workflow_runs: RUN_IDS.map((id) => ({ id })) })
	}

	const run_id = /runs\/(?<id>\d+)\/jobs/u.exec(request_path)?.groups?.['id']

	return run_id === undefined ? LOG : jobs_of(Number(run_id))
}

function requested_paths(): Array<string> {
	return vi.mocked(git_gh_exec.exec_gh_api).mock.calls.map(([options]) => options.path)
}

describe('ci_unit_durations_fetch.recent_durations — the runs the record is built from', () => {
	beforeEach(() => {
		vi.spyOn(git_gh_api_path, 'repo_api_path').mockReturnValue('repos/o/r')
		vi.spyOn(git_gh_exec, 'exec_gh_api').mockImplementation(
			async (options) => await answer(options.path),
		)
	})

	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('reads each counted run’s per-file times, passing over a run whose shards were skipped', async () => {
		const runs = await ci_unit_durations_fetch.recent_durations(2)

		expect(runs).toStrictEqual([
			{ 'a.test.ts': 12, 'b.test.ts': 1500 },
			{ 'a.test.ts': 12, 'b.test.ts': 1500 },
		])
		expect(requested_paths().filter((request) => request.endsWith('/logs'))).toStrictEqual([
			'repos/o/r/actions/jobs/11/logs',
			'repos/o/r/actions/jobs/33/logs',
		])
	})

	it('fetches no run past the count', async () => {
		await ci_unit_durations_fetch.recent_durations(1)

		expect(requested_paths().some((request) => request.includes('/runs/22/'))).toBe(false)
	})

	it('returns every run that timed its files when fewer than the count did', async () => {
		expect(await ci_unit_durations_fetch.recent_durations(10)).toHaveLength(RUN_IDS.length - 1)
	})
})
