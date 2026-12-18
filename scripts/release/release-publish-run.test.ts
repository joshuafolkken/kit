import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { release_publish_run } from './release-publish-run'

const VERSION = '1.342.0'
const RUN_ID = 39_108_200_869
const TITLE = 'Publish v1.342.0'
const RUNS_PATH = 'repos/{owner}/{repo}/actions/workflows/publish.yml/runs?per_page=100'
const JOBS_PATH = `/actions/runs/${String(RUN_ID)}/jobs`
const COMPLETED = 'completed'
const IN_PROGRESS = 'in_progress'
const FAILURE = 'failure'
const SUCCESS = 'success'
const NPM_JOB = 'publish-npm'
const RELEASE_JOB = 'create-release'

// `jobs` undefined: the jobs read fails.
function given_runs(runs: ReadonlyArray<object>, jobs?: ReadonlyArray<object>): void {
	vi.spyOn(git_gh_exec, 'exec_gh_api').mockImplementation(async ({ path }) => {
		if (!path.includes(JOBS_PATH)) return JSON.stringify({ workflow_runs: runs })
		if (jobs === undefined) throw new Error('HTTP 500')

		return JSON.stringify({ jobs })
	})
}

function run(title: string, status: string, conclusion?: string): object {
	return { id: RUN_ID, display_title: title, status, conclusion }
}

function job(name: string, conclusion: string): object {
	return { name, status: COMPLETED, conclusion }
}

const FAILED_RUN = run(TITLE, COMPLETED, FAILURE)
const RUN_AT_WORK = run(TITLE, IN_PROGRESS)

afterEach(() => {
	vi.restoreAllMocks()
})

function failed(failed_jobs: ReadonlyArray<string>, has_npm_job_failed: boolean): object {
	return { kind: 'failed', run: { run_id: RUN_ID, failed_jobs, has_npm_job_failed } }
}

describe('release_publish_run.publish_state — a failed run', () => {
	it('names the Publish run of the tag once it has failed', async () => {
		given_runs([FAILED_RUN], [job(NPM_JOB, FAILURE)])

		expect(await release_publish_run.publish_state(VERSION)).toEqual(failed([NPM_JOB], true))
		expect(git_gh_exec.exec_gh_api).toHaveBeenCalledWith({ path: RUNS_PATH })
	})

	it('names the failed jobs and clears npm when publish-npm passed', async () => {
		given_runs([FAILED_RUN], [job(NPM_JOB, SUCCESS), job(RELEASE_JOB, FAILURE)])

		expect(await release_publish_run.publish_state(VERSION)).toEqual(failed([RELEASE_JOB], false))
	})

	it('counts npm as failed when publish-npm was skipped behind a failed pack', async () => {
		given_runs([FAILED_RUN], [job('pack', FAILURE), job(NPM_JOB, 'skipped')])

		expect(await release_publish_run.publish_state(VERSION)).toEqual(failed(['pack'], true))
	})

	it('counts npm as failed when the jobs cannot be read', async () => {
		given_runs([FAILED_RUN])

		expect(await release_publish_run.publish_state(VERSION)).toEqual(failed([], true))
	})
})

describe('release_publish_run.publish_state — publish-npm succeeded', () => {
	it.each([
		['still at work', RUN_AT_WORK],
		['succeeded', run(TITLE, COMPLETED, SUCCESS)],
	])('answers npm-succeeded when the run has %s', async (_case, publish_run) => {
		given_runs([publish_run], [job(NPM_JOB, SUCCESS)])

		expect(await release_publish_run.publish_state(VERSION)).toEqual({ kind: 'npm-succeeded' })
	})
})

describe('release_publish_run.publish_state — pending', () => {
	it.each([
		['the run of another tag failed', [run('Publish v1.341.0', COMPLETED, FAILURE)]],
		['the run has no finished job yet', [RUN_AT_WORK]],
		['the run succeeded without a publish-npm job', [run(TITLE, COMPLETED, SUCCESS)]],
		['no run is listed yet', []],
	])('answers pending when %s', async (_case, runs) => {
		given_runs(runs, [])

		expect(await release_publish_run.publish_state(VERSION)).toEqual({ kind: 'pending' })
	})

	it('answers pending when publish-npm is still at work', async () => {
		// eslint-disable-next-line unicorn/no-null -- the REST API answers null for an unfinished job
		given_runs([RUN_AT_WORK], [{ name: NPM_JOB, status: IN_PROGRESS, conclusion: null }])

		expect(await release_publish_run.publish_state(VERSION)).toEqual({ kind: 'pending' })
	})

	it('answers pending when the runs cannot be read', async () => {
		vi.spyOn(git_gh_exec, 'exec_gh_api').mockRejectedValue(new Error('HTTP 404'))

		expect(await release_publish_run.publish_state(VERSION)).toEqual({ kind: 'pending' })
	})

	it('answers pending when the jobs of a run at work cannot be read', async () => {
		given_runs([RUN_AT_WORK])

		expect(await release_publish_run.publish_state(VERSION)).toEqual({ kind: 'pending' })
	})
})
