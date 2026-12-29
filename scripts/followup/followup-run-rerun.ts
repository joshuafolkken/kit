import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { git_gh_helpers } from '#scripts/gh/git-gh-helpers'
import { is_required_match, type MissingContexts } from '#scripts/gh/git-pr-checks-missing'
import { poll } from '#scripts/lib/poll'
import { z } from 'zod'
import { followup_job_rerun, MAX_CHECK_RERUNS } from './followup-job-rerun'

// **A required job a partial rerun dropped from its run's latest attempt** (joshuafolkken/kit#5778)
// leaves no failed job for `rerun-failed-jobs` to retry, so the wait's `MissingContextError` is
// answered by rerunning the whole run that lost it — the run whose `filter=all` jobs hold the context
// and whose `filter=latest` jobs do not. A context no job of the head's runs ever had (an outside
// app's check) is not ours to recover, unless a run failed before GitHub created every job
// (joshuafolkken/kit#6922): that run is rerun whole, up to `MAX_CHECK_RERUNS` reruns. A cancelled run
// is not: the concurrency group cancels a superseded run before it creates any job. A run with a
// failed latest job is not rerun, or a test the change broke could be retried into a merge.
//
// Kept as is (joshuafolkken/kit#9046): the rate of a partial rerun dropping `Checks` cannot be counted
// from the Actions history (every attempt of 38 reruns in 2026-11-01..09 lists a `Checks` job) and
// `followup` records no partial-vs-whole rerun, so no measured rate exceeds the break-even and the
// recovery stays. Revisit once `followup` records each partial rerun and each whole rerun it triggers.

const PAGE = 'per_page=100'
const FAILED_CONCLUSIONS: ReadonlySet<string> = new Set(['failure', 'cancelled', 'timed_out'])
// A run GitHub ended before it created its jobs: `failure`, or `startup_failure` (joshuafolkken/kit#9516).
const TRUNCATED_CONCLUSIONS: ReadonlySet<Conclusion> = new Set(['failure', 'startup_failure'])

// A `needs:`-gated job appears only once its prerequisites finish, and the longest `timeout-minutes`
// in `ci.yml` is 10. The poll backs off while the latest jobs stay the same (`poll.ts`).
const LATEST_ATTEMPTS = 40
const LATEST_INTERVAL_MS = 15_000

const job_schema = z.looseObject({ name: z.string(), conclusion: z.string().nullish() })
const jobs_page_schema = z.looseObject({ jobs: z.array(job_schema) })
const run_schema = z.looseObject({
	id: z.number(),
	status: z.string(),
	conclusion: z.string().nullish(),
	run_attempt: z.number(),
})
const runs_page_schema = z.looseObject({ workflow_runs: z.array(run_schema) })

type Conclusion = z.infer<typeof run_schema>['conclusion']
type Job = z.infer<typeof job_schema>

interface RunJobs {
	run_id: number
	run: z.infer<typeof run_schema>
	all: Array<Job>
	latest: Array<Job>
}

// `present`: every lost job is back in a latest attempt — its creation only trailed — so the wait is
// judged again with no rerun; `none`: nothing here recovers it.
type MissingOutcome = 'present' | 'rerun' | 'none'

async function read_jobs(run_id: number, filter: 'all' | 'latest'): Promise<Array<Job>> {
	const rest = `runs/${String(run_id)}/jobs?filter=${filter}&${PAGE}`
	const { jobs } = await followup_job_rerun.read_actions(rest, jobs_page_schema)

	return jobs
}

async function read_run_jobs(head_sha: string): Promise<Array<RunJobs>> {
	const rest = `runs?head_sha=${head_sha}&${PAGE}`
	const { workflow_runs } = await followup_job_rerun.read_actions(rest, runs_page_schema)

	return await Promise.all(
		workflow_runs.map(async (run) => ({
			run_id: run.id,
			run,
			all: await read_jobs(run.id, 'all'),
			latest: await read_jobs(run.id, 'latest'),
		})),
	)
}

function holds(jobs: ReadonlyArray<Job>, context: string): boolean {
	return jobs.some((job) => is_required_match(job.name, context))
}

function holds_every(jobs: ReadonlyArray<Job>, contexts: ReadonlyArray<string>): boolean {
	return contexts.every((context) => holds(jobs, context))
}

function has_failed_job(run: RunJobs): boolean {
	return run.latest.some((job) => FAILED_CONCLUSIONS.has(job.conclusion ?? ''))
}

function is_rerun_target(run: RunJobs, lost: ReadonlyArray<string>): boolean {
	if (has_failed_job(run)) return false

	return lost.some((context) => holds(run.all, context) && !holds(run.latest, context))
}

// A run GitHub failed with no failed job, before it created the jobs that carry the contexts.
function is_truncated(run: RunJobs): boolean {
	if (run.run.status !== 'completed' || run.run.run_attempt > MAX_CHECK_RERUNS) return false

	return TRUNCATED_CONCLUSIONS.has(run.run.conclusion) && !has_failed_job(run)
}

async function await_latest_jobs(
	runs: ReadonlyArray<RunJobs>,
	lost: ReadonlyArray<string>,
): Promise<void> {
	let latest: Array<Job> = []

	await poll.poll_until(
		async () => {
			const per_run = await Promise.all(
				runs.map(async ({ run_id }) => await read_jobs(run_id, 'latest')),
			)

			latest = per_run.flat()

			return holds_every(latest, lost)
		},
		{
			attempts: LATEST_ATTEMPTS,
			interval_ms: LATEST_INTERVAL_MS,
			backoff: {
				seen: () => JSON.stringify(latest.map(({ name, conclusion }) => [name, conclusion])),
			},
		},
	)
}

// One request per run, not retried: a rerun that landed before a transient failure would be
// refused the second time.
async function rerun_whole(
	runs: ReadonlyArray<RunJobs>,
	lost: ReadonlyArray<string>,
): Promise<void> {
	console.info(`🔁 Rerunning the whole CI run that lost required jobs: ${lost.join(', ')}`)
	await Promise.all(
		runs.map(
			async ({ run_id }) =>
				await git_gh_exec.exec_gh_api({
					path: followup_job_rerun.actions_api_path(`runs/${String(run_id)}/rerun`),
					method: 'POST',
					should_retry: false,
				}),
		),
	)
	await await_latest_jobs(runs, lost)
}

async function rerun_truncated(
	runs: ReadonlyArray<RunJobs>,
	contexts: ReadonlyArray<string>,
): Promise<MissingOutcome> {
	const targets = runs.filter((run) => is_truncated(run))
	if (targets.length === 0) return 'none'

	await rerun_whole(targets, contexts)

	return 'rerun'
}

async function recover(missing: MissingContexts): Promise<MissingOutcome> {
	const runs = await read_run_jobs(missing.head_sha)
	const lost = missing.contexts.filter((context) => runs.some((run) => holds(run.all, context)))
	if (lost.length === 0) return await rerun_truncated(runs, missing.contexts)
	const latest = runs.flatMap((run) => run.latest)
	if (holds_every(latest, lost)) return 'present'
	const targets = runs.filter((run) => is_rerun_target(run, lost))
	if (targets.length === 0) return 'none'
	const rerun = lost.filter((context) => targets.some((run) => holds(run.all, context)))

	await rerun_whole(targets, rerun)

	return 'rerun'
}

// A read or a rerun that fails is reported and answers `none`: the rerun is a recovery, so the
// failure is left to the failed-job rerun, and stands where that finds nothing.
async function recover_missing(missing: MissingContexts): Promise<MissingOutcome> {
	try {
		return await recover(missing)
	} catch (error) {
		console.info(`⚠️ CI run rerun failed: ${git_gh_helpers.get_error_message_with_stderr(error)}`)

		return 'none'
	}
}

const followup_run_rerun = {
	recover_missing,
}

export { followup_run_rerun, LATEST_ATTEMPTS, LATEST_INTERVAL_MS }
