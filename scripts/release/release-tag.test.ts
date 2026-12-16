import { git_gh_api_path } from '#scripts/gh/git-gh-api-path'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { release_tag } from './release-tag'

const VERSION = '1.342.0'
const HTTP_OK = 200
const ONE_MINUTE_SECONDS = 60
const TAGGED_LINE = '🏷 Tag v1.342.0 created'
const NEVER_APPEARED = 'never appeared'
const CANCEL_ISSUE = '#1481'

describe('release_tag.tag_name', () => {
	it('matches the tag auto-tag.yml creates', () => {
		expect(release_tag.tag_name(VERSION)).toBe('v1.342.0')
	})
})

describe('release_tag.configured_timeout_seconds', () => {
	it('takes a positive override', () => {
		expect(release_tag.configured_timeout_seconds('120')).toBe(120)
	})

	it('falls back for anything that is not a positive number', () => {
		expect(release_tag.configured_timeout_seconds(undefined)).toBe(
			release_tag.DEFAULT_TIMEOUT_SECONDS,
		)
		expect(release_tag.configured_timeout_seconds('0')).toBe(release_tag.DEFAULT_TIMEOUT_SECONDS)
		expect(release_tag.configured_timeout_seconds('later')).toBe(
			release_tag.DEFAULT_TIMEOUT_SECONDS,
		)
	})
})

describe('release_tag.attempts_for', () => {
	it('covers the whole budget', () => {
		const attempts = release_tag.attempts_for(ONE_MINUTE_SECONDS)

		expect(attempts * release_tag.TAG_POLL_INTERVAL_MS).toBeGreaterThanOrEqual(60_000)
	})

	it('polls every 5 seconds while the 1800-second budget stays whole', () => {
		const budget_ms = release_tag.DEFAULT_TIMEOUT_SECONDS * 1000

		expect(release_tag.TAG_POLL_INTERVAL_MS).toBe(5000)
		expect(release_tag.DEFAULT_TIMEOUT_SECONDS).toBe(1800)
		expect(release_tag.attempts_for(release_tag.DEFAULT_TIMEOUT_SECONDS)).toBe(budget_ms / 5000)
	})

	it('always makes at least one attempt', () => {
		expect(release_tag.attempts_for(1)).toBeGreaterThanOrEqual(1)
	})
})

describe('release_tag.format_result', () => {
	// npm and the GitHub Release follow the tag, so the tag line must not claim the release is out
	// (joshuafolkken/kit#3193).
	it('names the tag as created without calling the release published', () => {
		const text = release_tag.format_result(VERSION, true)

		expect(text).toBe(TAGGED_LINE)
		expect(text).not.toContain('published')
	})

	// The whole point of the watch: a merge that produced no tag published nothing, and reporting it
	// as a success is the failure joshuafolkken/kit#1169 §3 exists to prevent.
	it('reports a missing tag as a failure, not as a slow success', () => {
		const text = release_tag.format_result(VERSION, false)

		expect(text).toContain(NEVER_APPEARED)
		expect(text).toContain('nothing was published')
	})
})

const RUN_URL = 'https://github.com/joshuafolkken/kit/actions/runs/1'
const ENDED_IN_FAILURE = 'ended in failure'

function text_for(conclusion: string, failed_jobs: Array<string>): string {
	return release_tag.format_result(VERSION, false, { conclusion, url: RUN_URL, failed_jobs })
}

describe('release_tag.format_result by CI conclusion', () => {
	it('keeps the #1481 guidance for a cancelled run', () => {
		expect(text_for('cancelled', [])).toContain(CANCEL_ISSUE)
	})

	it('names the red CI, failed jobs, run URL and the rerun for a failed run', () => {
		const text = text_for('failure', ['Checks', 'Unit Tests (1/6)'])

		expect(text).toContain(ENDED_IN_FAILURE)
		expect(text).toContain('Checks, Unit Tests (1/6)')
		expect(text).toContain(RUN_URL)
		expect(text).toContain('pnpm josh release')
		expect(text).not.toContain(CANCEL_ISSUE)
	})

	it('omits the failed-jobs line when no job name could be read', () => {
		const text = text_for('failure', [])

		expect(text).toContain(ENDED_IN_FAILURE)
		expect(text).not.toContain('Failed jobs')
	})

	it('says only that the tag is missing when no run was found', () => {
		const text = release_tag.format_result(VERSION, false)

		expect(text).toContain(NEVER_APPEARED)
		expect(text).not.toContain(CANCEL_ISSUE)
		expect(text).not.toContain('failure')
	})
})

describe('release_tag.report', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('reads no CI run when the tag exists', async () => {
		const read = vi.spyOn(git_gh_exec, 'exec_gh_api')

		expect(await release_tag.report(VERSION, true)).toBe(TAGGED_LINE)
		expect(read).not.toHaveBeenCalled()
	})

	it('reports the failed run and its failed jobs', async () => {
		vi.spyOn(git_gh_exec, 'exec_gh_api')
			.mockResolvedValueOnce('{"id":7,"conclusion":"failure","url":"https://example.test/run/7"}')
			.mockResolvedValueOnce('["Checks"]')

		const text = await release_tag.report(VERSION, false)

		expect(text).toContain('Failed jobs: Checks.')
		expect(text).toContain('https://example.test/run/7')
	})

	it('falls back to the neutral text when no run matches the release commit', async () => {
		vi.spyOn(git_gh_exec, 'exec_gh_api').mockResolvedValue('null')

		const text = await release_tag.report(VERSION, false)

		expect(text).toContain(NEVER_APPEARED)
		expect(text).not.toContain(ENDED_IN_FAILURE)
	})

	it('falls back to the neutral text when the read fails', async () => {
		vi.spyOn(git_gh_exec, 'exec_gh_api').mockRejectedValue(new Error('gh down'))

		const text = await release_tag.report(VERSION, false)

		expect(text).toContain(NEVER_APPEARED)
		expect(text).not.toContain('#1481')
	})
})

describe('release_tag.poll_options_for', () => {
	const STAGE_ENV = 'JOSH_RELEASE_TEST_STAGE_TIMEOUT_SECONDS'

	afterEach(() => {
		vi.unstubAllEnvs()
	})

	it('takes the stage budget from its own environment variable', () => {
		vi.stubEnv(STAGE_ENV, String(ONE_MINUTE_SECONDS))

		expect(release_tag.poll_options_for(STAGE_ENV).attempts).toBe(
			release_tag.attempts_for(ONE_MINUTE_SECONDS),
		)
	})

	it('falls back to the default budget when the variable is unset', () => {
		expect(release_tag.poll_options_for(STAGE_ENV).attempts).toBe(
			release_tag.attempts_for(release_tag.DEFAULT_TIMEOUT_SECONDS),
		)
	})
})

describe('release_tag.wait_for_tag waiting line', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('shows its waiting line before the first tag read', async () => {
		const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
		const read = vi.spyOn(git_gh_exec, 'exec_gh_api_status').mockResolvedValue(HTTP_OK)

		expect(await release_tag.wait_for_tag(VERSION)).toBe(true)
		expect(write).toHaveBeenCalledWith('⏳ Waiting for tag v1.342.0 (CI on main)\n')
		expect(write.mock.invocationCallOrder[0]).toBeLessThan(read.mock.invocationCallOrder[0] ?? 0)
	})
})

describe('the tag reference path', () => {
	it('addresses the single ref REST answers 404 for when it is absent', () => {
		expect(git_gh_api_path.tag_ref_api_path('v1.342.0')).toBe(
			'repos/{owner}/{repo}/git/ref/tags/v1.342.0',
		)
	})
})
