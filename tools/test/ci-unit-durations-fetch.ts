import { git_gh_api_path } from '#scripts/gh/git-gh-api-path'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import type { Durations } from '#scripts/test/unit-durations'
import { z } from 'zod'
import { ci_unit_durations } from './ci-unit-durations'

// The fetching half of `josh test:durations`: the latest successful `pull_request` runs of the CI
// workflow, newest first, and each run's unit-shard job logs read into one run's per-file test time.
// A run whose unit shards did not all pass (a change that skipped them, say) is passed over.

const WORKFLOW_FILE = 'ci.yml'
const UNIT_JOB_PREFIX = 'Unit Tests'
const SUCCESS = 'success'
// A run may skip its unit shards, so a page holds more runs than the record is built from.
const RUNS_PER_PAGE = 50
const JOBS_PER_PAGE = 100

const run_schema = z.looseObject({ id: z.number() })

const run_list_schema = z.array(run_schema)

const runs_page_schema = z.looseObject({ workflow_runs: run_list_schema })

const job_schema = z.looseObject({
	id: z.number(),
	name: z.string(),
	conclusion: z.string().nullish(),
})

const jobs_page_schema = z.looseObject({ jobs: z.array(job_schema) })

type Job = z.infer<typeof job_schema>

function actions_path(rest: string): string {
	return `${git_gh_api_path.repo_api_path()}/actions/${rest}`
}

async function read_json(rest: string): Promise<unknown> {
	return JSON.parse(await git_gh_exec.exec_gh_api({ path: actions_path(rest) }))
}

async function recent_run_ids(): Promise<Array<number>> {
	const query = `event=pull_request&status=${SUCCESS}&per_page=${String(RUNS_PER_PAGE)}`
	const page = await read_json(`workflows/${WORKFLOW_FILE}/runs?${query}`)

	return runs_page_schema.parse(page).workflow_runs.map((run) => run.id)
}

// The run's unit shards, or none when any of them did not pass.
function unit_jobs_of(jobs: ReadonlyArray<Job>): Array<Job> {
	const units = jobs.filter((job) => job.name.startsWith(UNIT_JOB_PREFIX))

	return units.every((job) => job.conclusion === SUCCESS) ? units : []
}

// The log endpoint redirects to the plain text, which `gh api` follows; a vitest log is colored.
async function read_job_log(job: Job): Promise<string> {
	return await git_gh_exec.exec_gh_api({
		path: actions_path(`jobs/${String(job.id)}/logs`),
		should_allow_escapes: true,
	})
}

async function run_durations(run_id: number): Promise<Durations | undefined> {
	const page = await read_json(`runs/${String(run_id)}/jobs?per_page=${String(JOBS_PER_PAGE)}`)
	const units = unit_jobs_of(jobs_page_schema.parse(page).jobs)
	if (units.length === 0) return undefined

	const logs = await Promise.all(units.map(async (job) => await read_job_log(job)))
	const durations = ci_unit_durations.parse_logs(logs)

	return Object.keys(durations).length === 0 ? undefined : durations
}

// Read one run at a time, newest first, so no more runs are fetched than the record needs.
async function collect(
	run_ids: ReadonlyArray<number>,
	count: number,
	runs: ReadonlyArray<Durations>,
): Promise<Array<Durations>> {
	const [run_id, ...rest] = run_ids
	if (run_id === undefined || runs.length >= count) return [...runs]

	const durations = await run_durations(run_id)

	return await collect(rest, count, durations === undefined ? runs : [...runs, durations])
}

// The latest `count` runs that timed their unit files, newest first.
async function recent_durations(count: number): Promise<Array<Durations>> {
	return await collect(await recent_run_ids(), count, [])
}

const ci_unit_durations_fetch = { recent_durations, unit_jobs_of }

export { ci_unit_durations_fetch }
