import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { git_gh_exec } from './git-gh-exec'
import { make_pr_snapshot, OTHER_CHECK } from './git-pr-checks-fixture'
import { git_pr_checks_no_runs, NO_RUNS_GRACE_MS, NoRunsError } from './git-pr-checks-no-runs'
import type { PrStateSnapshot } from './git-pr-checks-parse'

// joshuafolkken/kit#9360: a head GitHub started no `pull_request` run for ends the wait by name once its
// count of zero outlasts the grace, read only while a required check is absent.

vi.mock(import('./git-gh-exec'), async (import_original) => {
	const actual = await import_original()

	return { ...actual, git_gh_exec: { ...actual.git_gh_exec, exec_gh_api: vi.fn() } }
})

const HEAD = 'abc123'
const NEXT_HEAD = 'def456'
const START = 1_000_000
const exec_gh_api = vi.mocked(git_gh_exec.exec_gh_api)

function runs(count: number): string {
	return JSON.stringify({ total_count: count })
}

function absent_snapshot(head_sha = HEAD): PrStateSnapshot {
	return make_pr_snapshot({
		rollup: [{ name: OTHER_CHECK, status: 'pass' }],
		merge_state_status: 'BLOCKED',
		head_sha,
	})
}

async function read_at(at: number, snapshot = absent_snapshot()): Promise<PrStateSnapshot> {
	vi.setSystemTime(at)
	const guarded = git_pr_checks_no_runs.guard_fetcher(async () => snapshot)

	return await guarded('branch', () => true)
}

beforeEach(() => {
	vi.useFakeTimers()
	git_pr_checks_no_runs.forget_no_runs()
	exec_gh_api.mockReset()
})

afterEach(() => {
	vi.useRealTimers()
})

describe('git_pr_checks_no_runs.guard_fetcher', () => {
	it('throws NoRunsError once a head has had no run for the whole grace', async () => {
		exec_gh_api.mockResolvedValue(runs(0))

		await read_at(START)
		await expect(read_at(START + NO_RUNS_GRACE_MS)).rejects.toThrow(NoRunsError)
		expect(exec_gh_api).toHaveBeenCalledWith({
			path: expect.stringContaining(`/actions/runs?head_sha=${HEAD}&event=pull_request`),
		})
	})

	it('does not throw inside the grace', async () => {
		exec_gh_api.mockResolvedValue(runs(0))

		await read_at(START)
		await expect(read_at(START + NO_RUNS_GRACE_MS - 1)).resolves.toStrictEqual(absent_snapshot())
	})

	it('stops asking about a head once a run appeared on it within the grace', async () => {
		exec_gh_api.mockResolvedValueOnce(runs(0)).mockResolvedValueOnce(runs(1))

		await read_at(START)
		await read_at(START + 1)
		await expect(read_at(START + NO_RUNS_GRACE_MS)).resolves.toBeDefined()
		expect(exec_gh_api).toHaveBeenCalledTimes(2)
	})

	it('counts the grace afresh for a new head', async () => {
		exec_gh_api.mockResolvedValue(runs(0))

		await read_at(START)
		await expect(
			read_at(START + NO_RUNS_GRACE_MS, absent_snapshot(NEXT_HEAD)),
		).resolves.toBeDefined()
	})
})

describe('git_pr_checks_no_runs.release_head', () => {
	it('no longer watches a head a pushed commit replaced', async () => {
		exec_gh_api.mockResolvedValue(runs(0))

		await read_at(START)
		git_pr_checks_no_runs.release_head(HEAD)
		await expect(read_at(START + NO_RUNS_GRACE_MS)).resolves.toBeDefined()
		expect(exec_gh_api).toHaveBeenCalledOnce()
	})
})

describe('git_pr_checks_no_runs.guard_fetcher — when it reads nothing', () => {
	it('reads nothing while the pull request is CLEAN or no required check is absent', async () => {
		await read_at(START, make_pr_snapshot({ head_sha: HEAD, merge_state_status: 'BLOCKED' }))
		await read_at(START, { ...absent_snapshot(), merge_state_status: 'CLEAN' })

		expect(exec_gh_api).not.toHaveBeenCalled()
	})

	it('takes a failed read as no evidence', async () => {
		exec_gh_api.mockRejectedValueOnce(new Error('HTTP 502')).mockResolvedValue(runs(0))

		await read_at(START)
		await read_at(START + NO_RUNS_GRACE_MS)
		await expect(read_at(START + NO_RUNS_GRACE_MS + 1)).resolves.toBeDefined()
	})
})

describe('git_pr_checks_no_runs.is_no_runs_cause', () => {
	it('recognizes the error message and nothing else', () => {
		expect(git_pr_checks_no_runs.is_no_runs_cause(new NoRunsError(HEAD).message)).toBe(true)
		expect(git_pr_checks_no_runs.is_no_runs_cause('Timed out waiting for PR checks')).toBe(false)
	})
})
