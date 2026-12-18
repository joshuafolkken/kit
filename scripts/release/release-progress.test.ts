import { git_gh_api_path } from '#scripts/gh/git-gh-api-path'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { file_reader } from '#scripts/lib/read-file'
import { npm_registry, type PublicListing } from '#scripts/version/npm-registry'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { release_progress } from './release-progress'

const VERSION = '1.342.0'
const PACKAGE = '@joshuafolkken/kit'
const NPM_URL = 'https://www.npmjs.com/package/@joshuafolkken/kit/v/1.342.0'
const RELEASE_URL = 'https://github.com/joshuafolkken/kit/releases/tag/v1.342.0'
const COMPLETE_LINE = '🎉 Release v1.342.0 complete'
const SUCCESS = 0
const FAILURE = 1
const TAG = 'v1.342.0'
const RUN_ID = 39_108_200_869
const ACTIONS_PATH = '/actions/'
const RUNS_PATH = '/actions/workflows/publish.yml/runs'
const JOBS_PATH = `/actions/runs/${String(RUN_ID)}/jobs`
const NPM_FAILED_PHRASE = 'before npm listed'
const NPM_UNCONFIRMED = 'npm has not listed'
const NPM_JOB = 'publish-npm'
// The default npm wait, long enough that a test reaching its end would time out.
const DEFAULT_NPM_TIMEOUT_SECONDS = '1800'
const MISSED_NPM = '❌ Not published to npm'
const MISSED_RELEASE = '❌ No GitHub Release: v1.342.0'
const WORKFLOWS_DIRECTORY = '.github/workflows/'
const PUBLISH_WORKFLOW = 'publish.yml'
const RELEASE_WORKFLOW = 'github-release.yml'
const PUBLISH_RUN = 'Publish run'
const NPM_LABEL = `Waiting for npm to list ${PACKAGE}@${VERSION} (publish.yml: pack → publish-npm)`
const registry_label = `Waiting for the npm registry to list ${PACKAGE}@${VERSION} (publish-npm succeeded; npm usually takes several minutes)`

function given_manifest(manifest: object): void {
	vi.spyOn(file_reader, 'read_if_readable').mockReturnValue(JSON.stringify(manifest))
}

// The manifest reads as given; a workflow file under `.github/workflows/` exists only when named.
function given_workflows(...workflows: ReadonlyArray<string>): void {
	const manifest = JSON.stringify({ name: PACKAGE, version: VERSION })

	vi.spyOn(file_reader, 'read_if_readable').mockImplementation((file_path) => {
		if (!file_path.includes(WORKFLOWS_DIRECTORY)) return manifest

		return workflows.some((workflow) => file_path.endsWith(workflow)) ? 'on: push' : undefined
	})
}

function given_publishing(package_name: string | undefined): void {
	vi.spyOn(npm_registry, 'published_package_name').mockReturnValue(package_name)
}

const LISTED: PublicListing = { kind: 'listed' }
const ABSENT: PublicListing = { kind: 'absent' }
const READ_ERROR = 'Public npm request failed: @joshuafolkken/kit: timed out:'
const DID_NOT_FINISH = 'did not finish'

function given_listing(listing: PublicListing): void {
	vi.spyOn(npm_registry, 'read_public_listing').mockReturnValue(listing)
}

function given_npm(is_published: boolean): void {
	given_listing(is_published ? LISTED : ABSENT)
}

// `gh api` answers the release (by its URL, 404 until it exists), the Publish runs list and a
// run's jobs.
function given_gh(
	release_url: string | undefined,
	runs: ReadonlyArray<object> = [],
	jobs: ReadonlyArray<object> = [],
): void {
	vi.spyOn(git_gh_exec, 'exec_gh_api').mockImplementation(async ({ path }) => {
		if (path.includes(RUNS_PATH)) return JSON.stringify({ workflow_runs: runs })
		if (path.includes(JOBS_PATH)) return JSON.stringify({ jobs })
		if (release_url === undefined) throw new Error('HTTP 404')

		return release_url
	})
}

function given_release(url: string | undefined): void {
	given_gh(url)
}

// A run still at work has no conclusion yet.
function publish_run(status: string, conclusion?: string): object {
	return { id: RUN_ID, display_title: `Publish ${TAG}`, status, conclusion }
}

function job(name: string, conclusion: string): object {
	return { name, status: 'completed', conclusion }
}

function release_reads(): number {
	return vi
		.mocked(git_gh_exec.exec_gh_api)
		.mock.calls.filter(([request]) => !request.path.includes(ACTIONS_PATH)).length
}

// The waiting lines go to stdout directly, apart from the stage lines `console.info` prints.
function waited(): string {
	return vi
		.mocked(process.stdout.write)
		.mock.calls.map((call) => String(call[0]))
		.join('')
}

function first_call_order(mocked: {
	mock: { invocationCallOrder: ReadonlyArray<number> }
}): number {
	return mocked.mock.invocationCallOrder[0] ?? Infinity
}

function printed(): string {
	return vi
		.mocked(console.info)
		.mock.calls.map((call) => String(call[0]))
		.join('\n')
}

beforeEach(() => {
	// One attempt per stage, so a stage that is not reached costs no wall clock.
	vi.stubEnv(release_progress.NPM_TIMEOUT_ENV, '1')
	vi.stubEnv(release_progress.GITHUB_RELEASE_TIMEOUT_ENV, '1')
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
	given_manifest({ name: PACKAGE, version: VERSION })
	given_publishing(PACKAGE)
})

afterEach(() => {
	vi.unstubAllEnvs()
	vi.restoreAllMocks()
})

describe('release_progress stage lines', () => {
	it('links the pull request when it is opened and when it merges', () => {
		const url = 'https://github.com/joshuafolkken/kit/pull/7'

		expect(release_progress.pr_opened_line(url)).toBe(`📝 Release PR opened: ${url}`)
		expect(release_progress.pr_merged_line(url)).toBe(`🔀 Release PR merged: ${url}`)
	})

	it('links the npm page of the released version', () => {
		expect(release_progress.npm_package_url(PACKAGE, VERSION)).toBe(NPM_URL)
	})

	it('addresses the release REST answers 404 for until it exists', () => {
		expect(git_gh_api_path.release_by_tag_api_path('v1.342.0')).toBe(
			'repos/{owner}/{repo}/releases/tags/v1.342.0',
		)
	})
})

describe('release_progress.wait_for_distribution', () => {
	it('prints each stage with its link and then the completion line', async () => {
		given_npm(true)
		given_release(RELEASE_URL)

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(SUCCESS)
		expect(printed()).toBe(
			[
				`📦 Published to npm: ${NPM_URL}`,
				`📰 GitHub Release created: ${RELEASE_URL}`,
				COMPLETE_LINE,
			].join('\n'),
		)
	})
})

describe('release_progress.wait_for_distribution when a stage is not reached', () => {
	it('names npm as not reached and stops before the release watch when npm times out', async () => {
		given_npm(false)
		given_release(RELEASE_URL)

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(printed()).toContain(MISSED_NPM)
		expect(printed()).not.toContain('🎉')
		expect(release_reads()).toBe(0)
	})

	it('names the GitHub Release as not reached when it times out', async () => {
		given_npm(true)
		given_release(undefined)

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(printed()).toContain('📦 Published to npm')
		expect(printed()).toContain(MISSED_RELEASE)
		expect(printed()).not.toContain('🎉')
	})

	it('skips the npm stage for a repository that does not publish to npm', async () => {
		given_publishing(undefined)
		given_npm(false)
		given_release(RELEASE_URL)

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(SUCCESS)
		expect(npm_registry.read_public_listing).not.toHaveBeenCalled()
		expect(printed()).not.toContain('npm')
		expect(waited()).not.toContain('npm')
		expect(printed()).toContain(COMPLETE_LINE)
	})
})

describe('release_progress.wait_for_distribution waiting lines', () => {
	it('shows one static waiting line and one elapsed line per stage when stdout is not a terminal', async () => {
		given_npm(true)
		given_release(RELEASE_URL)

		await release_progress.wait_for_distribution(VERSION)

		const npm_label = NPM_LABEL
		const release_label = `Waiting for the GitHub Release ${TAG}`

		// The elapsed seconds depend on the machine, so they are masked before the lines are compared.
		expect(waited().replaceAll(/: [\d.]+ s$/gmu, ': N s')).toBe(
			[
				`⏳ ${npm_label}\n`,
				`⏱️ ${npm_label}: N s\n`,
				`⏳ ${release_label}\n`,
				`⏱️ ${release_label}: N s\n`,
			].join(''),
		)
		expect(first_call_order(vi.mocked(process.stdout.write))).toBeLessThan(
			first_call_order(vi.mocked(npm_registry.read_public_listing)),
		)
	})
})

describe('release_progress.wait_for_distribution hint when the GitHub Release times out', () => {
	beforeEach(() => {
		given_npm(true)
		given_release(undefined)
	})

	// kit's own layout: publish.yml's create-release job opens the release.
	it('points at the Publish run when the repository has publish.yml', async () => {
		given_workflows(PUBLISH_WORKFLOW)

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(printed()).toContain(
			`${MISSED_RELEASE} never got one.\n  Check the Publish run for ${TAG}: its create-release job did not finish.`,
		)
	})

	// The distributed workflow opens a consumer's release, even when it waits for the consumer's Publish.
	it.each([
		['no publish.yml', [RELEASE_WORKFLOW]],
		['its own publish.yml', [PUBLISH_WORKFLOW, RELEASE_WORKFLOW]],
	])('points at the GitHub Release run in a consumer with %s', async (_layout, workflows) => {
		given_workflows(...workflows)

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(printed()).toContain(`Check the GitHub Release ${TAG} run`)
		expect(printed()).not.toContain(PUBLISH_RUN)
	})

	it('points at josh sync when the repository has neither release workflow', async () => {
		given_workflows()

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(printed()).toContain('run pnpm josh sync to install the GitHub Release workflow')
		expect(printed()).not.toContain(PUBLISH_RUN)
	})
})

// The run's jobs tell whether npm's own job failed or only a job beside it.
describe('release_progress.wait_for_distribution — which job failed the Publish run', () => {
	it('names the failed job and leaves npm unconfirmed when publish-npm passed', async () => {
		given_npm(false)
		given_gh(
			RELEASE_URL,
			[publish_run('completed', 'failure')],
			[job(NPM_JOB, 'success'), job('create-release', 'failure')],
		)

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(printed()).toContain(`failed (run ${String(RUN_ID)}) in create-release`)
		expect(printed()).toContain(`${NPM_UNCONFIRMED} ${TAG} yet: check ${NPM_URL}`)
		expect(printed()).not.toContain(NPM_FAILED_PHRASE)
	})

	it('reports the npm failure when publish-npm itself failed', async () => {
		given_npm(false)
		given_gh(RELEASE_URL, [publish_run('completed', 'failure')], [job(NPM_JOB, 'failure')])

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(printed()).toContain(`failed (run ${String(RUN_ID)}) ${NPM_FAILED_PHRASE} ${TAG}.`)
		expect(printed()).not.toContain(NPM_UNCONFIRMED)
	})
})

describe('release_progress.wait_for_distribution when the Publish run fails', () => {
	// Before the fix the npm wait polled only the registry and ran out its full timeout here.
	it('stops on the first read and names the failed run instead of waiting out the timeout', async () => {
		vi.stubEnv(release_progress.NPM_TIMEOUT_ENV, DEFAULT_NPM_TIMEOUT_SECONDS)
		given_npm(false)
		given_gh(RELEASE_URL, [publish_run('completed', 'failure')])

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(npm_registry.read_public_listing).toHaveBeenCalledTimes(1)
		expect(printed()).toContain(`❌ Publish ${TAG} failed (run ${String(RUN_ID)})`)
		expect(printed()).toContain(`gh run view ${String(RUN_ID)}`)
		expect(release_reads()).toBe(0)
	})

	it.each([
		['not listed yet', []],
		['still running', [publish_run('in_progress')]],
		['succeeded ahead of the registry', [publish_run('completed', 'success')]],
	])('keeps waiting for npm while the run is %s', async (_state, runs) => {
		given_npm(false)
		given_gh(RELEASE_URL, runs)

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(printed()).toContain(MISSED_NPM)
		expect(printed()).not.toContain('failed (run')
	})

	it('keeps waiting for npm when the runs cannot be read', async () => {
		given_npm(false)
		vi.spyOn(git_gh_exec, 'exec_gh_api').mockRejectedValue(new Error('HTTP 404'))

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(printed()).toContain(MISSED_NPM)
	})

	it('reaches the completion line when npm has the version even beside a failed run', async () => {
		given_npm(true)
		given_gh(RELEASE_URL, [publish_run('completed', 'failure')])

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(SUCCESS)
		expect(printed()).toContain(COMPLETE_LINE)
	})
})

// After publish-npm succeeds, the wait left is npm's own listing lag, shown under its own line.
describe('release_progress.wait_for_distribution — the npm registry lag', () => {
	it('moves to the registry wait once publish-npm succeeded ahead of the listing', async () => {
		vi.spyOn(npm_registry, 'read_public_listing')
			.mockReturnValueOnce(ABSENT)
			.mockReturnValue(LISTED)
		given_gh(RELEASE_URL, [publish_run('in_progress')], [job(NPM_JOB, 'success')])

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(SUCCESS)
		expect(waited()).toContain(`⏳ ${NPM_LABEL}\n⏱️ ${NPM_LABEL}: `)
		expect(waited()).toContain(`⏳ ${registry_label}\n`)
		expect(printed()).toContain(`📦 Published to npm: ${NPM_URL}`)
	})

	// publish-npm succeeded, so the line must not send the reader to a job that finished (v1.4143.0).
	it('says npm still answers absent when the registry wait times out', async () => {
		given_npm(false)
		given_gh(RELEASE_URL, [publish_run('completed', 'success')], [job(NPM_JOB, 'success')])

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(waited()).toContain(registry_label)
		expect(printed()).toContain(
			`❌ Not listed on npm yet: publish-npm succeeded, but the registry still answers ${PACKAGE}@${VERSION} as absent.\n  Check ${NPM_URL}`,
		)
		expect(printed()).not.toContain(MISSED_NPM)
		expect(printed()).not.toContain(DID_NOT_FINISH)
		expect(release_reads()).toBe(0)
	})

	it('ends with the first wait when npm lists the version before publish-npm succeeds', async () => {
		given_npm(true)
		given_gh(RELEASE_URL, [publish_run('in_progress')])

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(SUCCESS)
		expect(waited()).not.toContain(registry_label)
	})
})

// A read that fails every time (the v1.4143.0 timeouts) is not the registry answering "absent".
describe('release_progress.wait_for_distribution — registry reads that keep failing', () => {
	it('names the failed registry read, not absence, when every read fails', async () => {
		given_listing({ kind: 'unreadable', reason: READ_ERROR })
		given_gh(RELEASE_URL, [publish_run('completed', 'success')], [job(NPM_JOB, 'success')])

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(printed()).toContain(
			`❌ npm listing unconfirmed: publish-npm succeeded, but reading ${PACKAGE}@${VERSION} from the registry failed (last error: ${READ_ERROR}).`,
		)
		expect(printed()).not.toContain('as absent')
		expect(printed()).not.toContain(DID_NOT_FINISH)
	})
})

// Without word of publish-npm the npm wait stays the one it was before the registry wait existed.
describe('release_progress.wait_for_distribution — no registry wait without publish-npm', () => {
	it('stays in the first wait when the runs cannot be read', async () => {
		given_npm(false)
		vi.spyOn(git_gh_exec, 'exec_gh_api').mockRejectedValue(new Error('HTTP 404'))

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(waited()).not.toContain(registry_label)
		expect(printed()).toContain(MISSED_NPM)
	})

	it('reports the failed run without the registry wait when the Publish run fails', async () => {
		given_npm(false)
		given_gh(RELEASE_URL, [publish_run('completed', 'failure')])

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(FAILURE)
		expect(waited()).not.toContain(registry_label)
		expect(printed()).toContain(`❌ Publish ${TAG} failed (run ${String(RUN_ID)})`)
	})
})

// The npm stage asks the one publishing answer `josh sync` distributes publish.yml on, never
// `private`: a private manifest npm carries is still waited for.
describe('release_progress.wait_for_distribution — which repositories wait for npm', () => {
	it('asks the publishing answer of the release work tree', async () => {
		given_npm(true)
		given_release(RELEASE_URL)

		await release_progress.wait_for_distribution(VERSION)

		expect(npm_registry.published_package_name).toHaveBeenCalledWith(process.cwd())
	})

	it('waits for npm whatever the manifest says about private', async () => {
		given_manifest({ name: PACKAGE, private: true })
		given_npm(true)
		given_release(RELEASE_URL)

		expect(await release_progress.wait_for_distribution(VERSION)).toBe(SUCCESS)
		expect(printed()).toContain(`📦 Published to npm: ${NPM_URL}`)
	})
})
