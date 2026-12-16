import { git_gh_api_path } from '#scripts/gh/git-gh-api-path'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { poll, type PollOptions } from '#scripts/lib/poll'
import { wait_line } from '#scripts/lib/wait-line'
import { z } from 'zod'

// **The release is not finished when the pull request merges — it is finished when the tag exists.**
//
// Merging is what starts the distribution chain: `ci.yml`'s `notify-auto-tag` dispatches, `auto-tag.yml`
// creates `v<version>`, and `publish.yml` / `production.yml` run off that tag. Every link after the
// merge can fail silently — a later push to main cancels the release commit's CI run, so nothing
// dispatches and nothing is tagged. A release a person types has no next cycle to pick it up, so the
// person would walk away believing something shipped when nothing did.
//
// So this waits for the tag and **reports its absence as a failure**.

interface CiRun {
	conclusion: string | null
	url: string
	failed_jobs: Array<string>
}

const run_schema = z.object({ id: z.number(), conclusion: z.string().nullable(), url: z.string() })

const HTTP_OK = 200
const TAG_POLL_INTERVAL_MS = 5000
const MILLISECONDS_PER_SECOND = 1000

// Long enough for main's full CI run plus the dispatch hop that follows it. A release that has not
// been tagged after this has not been slow, it has been lost — which is the answer this reports.
const DEFAULT_TIMEOUT_SECONDS = 1800
const TIMEOUT_ENV = 'JOSH_RELEASE_TAG_TIMEOUT_SECONDS'

function tag_name(version: string): string {
	return `v${version}`
}

function configured_timeout_seconds(raw: string | undefined): number {
	const parsed = Number(raw)

	if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_TIMEOUT_SECONDS

	return parsed
}

function attempts_for(timeout_seconds: number): number {
	const budget_ms = timeout_seconds * MILLISECONDS_PER_SECOND

	return Math.max(1, Math.ceil(budget_ms / TAG_POLL_INTERVAL_MS))
}

// REST answers 404 for a tag that does not exist, so the status code alone is the whole question.
async function tag_exists(version: string): Promise<boolean> {
	const status = await git_gh_exec.exec_gh_api_status(
		git_gh_api_path.tag_ref_api_path(tag_name(version)),
	)

	return status === HTTP_OK
}

// The poll budget for one watched stage, read from that stage's environment variable. Every stage
// `josh release` waits on — the tag, npm and the GitHub Release — is tuned the same way.
function poll_options_for(
	timeout_environment: string,
	sleeper?: (duration_ms: number) => Promise<void>,
): PollOptions {
	const timeout_seconds = configured_timeout_seconds(process.env[timeout_environment])

	// Spread rather than a conditional call: `exactOptionalPropertyTypes` refuses an explicit
	// `sleeper: undefined`, and writing the call twice to satisfy it would duplicate the predicate.
	return {
		attempts: attempts_for(timeout_seconds),
		interval_ms: TAG_POLL_INTERVAL_MS,
		...(sleeper !== undefined && { sleeper }),
	}
}

async function wait_for_tag(
	version: string,
	sleeper?: (duration_ms: number) => Promise<void>,
): Promise<boolean> {
	return await wait_line.during(
		`Waiting for tag ${tag_name(version)} (CI on main)`,
		async () =>
			await poll.poll_until(
				async () => await tag_exists(version),
				poll_options_for(TIMEOUT_ENV, sleeper),
			),
	)
}

// **The failure text says what did not happen rather than what went wrong**, because the command
// cannot know which link broke — only that the tag it was waiting for is not there, and that nothing
// downstream of the tag can have run. **The tag is not the release**: npm and
// the GitHub Release follow it, so the success line names only the tag.
function missing_lines(version: string): Array<string> {
	return [
		`❌ ${tag_name(version)} never appeared.`,
		`  The release pull request merged, but no tag was created, so nothing was published.`,
	]
}

function format_failure(version: string, run: CiRun): string {
	const jobs = run.failed_jobs.length > 0 ? ` Failed jobs: ${run.failed_jobs.join(', ')}.` : ''

	return [
		...missing_lines(version),
		`  CI on main ended in failure, which skips the tag.${jobs}`,
		`  Run: ${run.url}`,
		`  Make main green again, then run \`pnpm josh release\` again — it ships as the next version.`,
	].join('\n')
}

function format_cancelled(version: string): string {
	return [
		...missing_lines(version),
		`  Check the CI run on main: a later push cancels the release commit's run, which skips the tag (joshuafolkken/kit#1481).`,
	].join('\n')
}

function format_missing(version: string, run?: CiRun): string {
	if (run?.conclusion === 'failure') return format_failure(version, run)
	if (run?.conclusion === 'cancelled') return format_cancelled(version)

	return missing_lines(version).join('\n')
}

function format_result(version: string, is_tagged: boolean, run?: CiRun): string {
	if (is_tagged) return `🏷 Tag ${tag_name(version)} created`

	return format_missing(version, run)
}

async function read_failed_jobs(run_id: number): Promise<Array<string>> {
	try {
		const text = await git_gh_exec.exec_gh_api({
			path: `${git_gh_api_path.repo_api_path()}/actions/runs/${String(run_id)}/jobs?per_page=100`,
			jq_filter: '[.jobs[] | select(.conclusion == "failure") | .name]',
		})

		return z.array(z.string()).parse(JSON.parse(text))
	} catch {
		return []
	}
}

// The release commit's `ci.yml` push run on main, matched by the version its commit message names
// (`release/v<version>`). Any read failure is "unknown": the report must still print.
async function read_ci_run(version: string): Promise<CiRun | undefined> {
	try {
		const text = await git_gh_exec.exec_gh_api({
			path: `${git_gh_api_path.repo_api_path()}/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=20`,
			jq_filter: `[.workflow_runs[] | select(.head_commit.message | contains("${tag_name(version)}")) | {id, conclusion, url: .html_url}][0]`,
		})
		const run = run_schema.safeParse(JSON.parse(text))

		if (!run.success) return undefined

		return { ...run.data, failed_jobs: await read_failed_jobs(run.data.id) }
	} catch {
		return undefined
	}
}

// The text `josh release` prints once the tag wait ends. The CI run is read only when the tag is
// missing, so a tagged release costs no extra request.
async function report(version: string, is_tagged: boolean): Promise<string> {
	if (is_tagged) return format_result(version, true)

	return format_result(version, false, await read_ci_run(version))
}

const release_tag = {
	attempts_for,
	configured_timeout_seconds,
	format_result,
	report,
	poll_options_for,
	tag_name,
	wait_for_tag,
	DEFAULT_TIMEOUT_SECONDS,
	TAG_POLL_INTERVAL_MS,
}

export { release_tag }
