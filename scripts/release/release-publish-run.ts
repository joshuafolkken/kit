import { git_gh_api_path } from '#scripts/gh/git-gh-api-path'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { json_value } from '#scripts/lib/json-value'
import { github_release_runs, type JobOutcomes, type RunSource } from './github-release-runs'
import { release_tag } from './release-tag'

// The tag's Publish run as `pnpm josh release` sees it through `gh`, so the npm wait can end the
// moment that run fails instead of waiting out its timeout for a version that will never appear, and
// can say when it is only npm's own listing lag that is left once `publish-npm` has succeeded.

const PUBLISH_WORKFLOW = 'publish.yml'
const NPM_JOBS = ['publish-npm']

// `has_npm_job_failed` holds unless `publish-npm` succeeded — so also when the jobs could not be
// read, since nothing then shows that npm took the version.
interface FailedRun {
	run_id: number
	failed_jobs: ReadonlyArray<string>
	has_npm_job_failed: boolean
}

function gh_run_source(): RunSource {
	return {
		read: async (api_path) =>
			json_value.parse_or_undefined(
				await git_gh_exec.exec_gh_api({ path: `${git_gh_api_path.repo_api_path()}${api_path}` }),
			),
		workflow: PUBLISH_WORKFLOW,
		jobs: [],
		release_run_workflow: undefined,
	}
}

async function read_job_outcomes(source: RunSource, run_id: number): Promise<JobOutcomes> {
	try {
		return await github_release_runs.job_outcomes(source, run_id)
	} catch {
		return { failed: [], succeeded: [] }
	}
}

// Where the tag's Publish run stands for npm: failed, its `publish-npm` job succeeded (npm has the
// upload but may not list it yet), or neither so far.
type PublishState =
	{ kind: 'failed'; run: FailedRun } | { kind: 'npm-succeeded' } | { kind: 'pending' }

const PENDING: PublishState = { kind: 'pending' }

// Only a `publish-npm` that succeeded clears npm: one skipped because `pack` failed never publishes.
function has_npm_job_succeeded(succeeded: ReadonlyArray<string>): boolean {
	return succeeded.some((name) => github_release_runs.is_named_job(name, NPM_JOBS))
}

async function describe_failure(source: RunSource, run_id: number): Promise<FailedRun> {
	const { failed, succeeded } = await read_job_outcomes(source, run_id)

	return { run_id, failed_jobs: failed, has_npm_job_failed: !has_npm_job_succeeded(succeeded) }
}

async function npm_job_state(source: RunSource, run_id: number): Promise<PublishState> {
	const { succeeded } = await read_job_outcomes(source, run_id)

	return has_npm_job_succeeded(succeeded) ? { kind: 'npm-succeeded' } : PENDING
}

// A repository without the workflow, or a read that fails, tells nothing about the run, so the npm
// wait goes on as it did before the run was asked about.
async function publish_state(version: string): Promise<PublishState> {
	try {
		const source = gh_run_source()
		const run = await github_release_runs.publish_run(
			source,
			PUBLISH_WORKFLOW,
			release_tag.tag_name(version),
		)
		if (!run) return PENDING
		if (github_release_runs.run_state(run) !== 'failed') return await npm_job_state(source, run.id)

		return { kind: 'failed', run: await describe_failure(source, run.id) }
	} catch {
		return PENDING
	}
}

const release_publish_run = { publish_state }

export type { FailedRun, PublishState }
export { release_publish_run }
