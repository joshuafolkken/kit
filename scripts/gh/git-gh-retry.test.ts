import { describe, expect, it, vi } from 'vitest'
import { gh_failure } from './git-gh-failure'
import { gh_retry, type RetryHooks } from './git-gh-retry'

// joshuafolkken/kit#4717: a request GitHub failed transiently — a 5xx, or no answer at all — is asked
// again a bounded number of times, one log line per retry; a 4xx, a timeout and a non-gh error are not.

const { MAX_ATTEMPTS, RETRY_DELAYS_MS, is_transient, spent_note, with_retry, with_read_retry } =
	gh_retry
const BAD_GATEWAY = 'gh: Server Error (HTTP 502)'
const EMPTY_ANSWER = 'unexpected end of JSON input'
const OK = 'ok'
const NO_ANSWER = 'error connecting to api.github.com'
const SERVER_ERROR_STATUS = 503
const NOT_FOUND_STATUS = 404
const NO_GITHUB_HOST =
	'unable to expand placeholder in path: none of the git remotes configured for this repository point to a known GitHub host. To tell gh about a new GitHub host, please use `gh auth login`'

function gh_error(
	message: string,
	{ status, cause = {} }: { status?: number; cause?: unknown } = {},
): Error {
	return gh_failure.attach(new Error(message, { cause }), { status })
}

function hooks(): RetryHooks & { waits: Array<number>; notes: Array<string> } {
	const waits: Array<number> = []
	const notes: Array<string> = []

	return {
		waits,
		notes,
		wait: async (milliseconds) => {
			waits.push(milliseconds)
		},
		note: (text) => {
			notes.push(text)
		},
	}
}

function failing_then(failures: Array<Error>): () => Promise<string> {
	const queue = [...failures]

	return vi.fn(async () => {
		const failure = queue.shift()

		if (failure !== undefined) throw failure

		return OK
	})
}

describe('gh_retry.with_retry', () => {
	it('succeeds on the retry after a 502, leaving one log line', async () => {
		const request = failing_then([gh_error(BAD_GATEWAY)])
		const recorded = hooks()

		await expect(with_retry(request, recorded)).resolves.toBe(OK)
		expect(request).toHaveBeenCalledTimes(2)
		expect(recorded.waits).toEqual([RETRY_DELAYS_MS[0]])
		expect(recorded.notes).toHaveLength(1)
		expect(recorded.notes[0]).toContain(BAD_GATEWAY)
	})

	it('throws the last failure once every attempt failed, one log line per retry and one when spent', async () => {
		const last = gh_error(BAD_GATEWAY)
		const request = failing_then([gh_error(BAD_GATEWAY), gh_error(BAD_GATEWAY), last])
		const recorded = hooks()

		await expect(with_retry(request, recorded)).rejects.toBe(last)
		expect(request).toHaveBeenCalledTimes(MAX_ATTEMPTS)
		expect(recorded.waits).toEqual(RETRY_DELAYS_MS)
		expect(recorded.notes).toHaveLength(MAX_ATTEMPTS)
	})

	it('does not retry a 4xx', async () => {
		const not_found = gh_error('gh: Not Found (HTTP 404)', { status: NOT_FOUND_STATUS })
		const request = failing_then([not_found])
		const recorded = hooks()

		await expect(with_retry(request, recorded)).rejects.toBe(not_found)
		expect(request).toHaveBeenCalledTimes(1)
		expect(recorded.notes).toEqual([])
	})
})

// joshuafolkken/kit#5052: a request transient to its last attempt leaves the line a stopped ship stage
// reads as the infrastructure; a recovered one leaves none.
describe('gh_retry.with_retry — a spent retry', () => {
	it('notes a request transient to its last attempt as spent, naming its failure', async () => {
		const request = failing_then(Array.from({ length: MAX_ATTEMPTS }, () => gh_error(EMPTY_ANSWER)))
		const recorded = hooks()

		await expect(with_retry(request, recorded)).rejects.toThrow(EMPTY_ANSWER)
		expect(recorded.notes.at(-1)).toBe(spent_note(EMPTY_ANSWER))
	})

	it('notes no spent retry when a retry recovers', async () => {
		const recorded = hooks()

		await with_retry(failing_then([gh_error(EMPTY_ANSWER)]), recorded)
		expect(recorded.notes).not.toContain(spent_note(EMPTY_ANSWER))
	})
})

describe('gh_retry.is_transient', () => {
	it('reads a 5xx from the error document', () => {
		expect(is_transient(gh_error('gh: failed', { status: SERVER_ERROR_STATUS }))).toBe(true)
	})

	it("reads a 5xx from gh's summary line when the body is not GitHub's document", () => {
		expect(is_transient(gh_error(BAD_GATEWAY))).toBe(true)
	})

	it('treats a request that got no answer as a connection error', () => {
		expect(is_transient(gh_error(NO_ANSWER))).toBe(true)
	})

	it('does not retry a GraphQL error, which GitHub answered with a body and no status', () => {
		const answered = Object.assign(new Error('failed'), { stdout: '{"errors":[{"message":"x"}]}' })

		expect(
			is_transient(gh_error('GraphQL: x (enablePullRequestAutoMerge)', { cause: answered })),
		).toBe(false)
	})

	it('does not retry a 4xx read from the summary line', () => {
		expect(is_transient(gh_error('gh: Validation Failed (HTTP 422)'))).toBe(false)
	})

	it('does not retry a timed-out request', () => {
		expect(is_transient(gh_error('gh request timed out', { cause: { timedOut: true } }))).toBe(
			false,
		)
	})

	it('does not retry a request gh refused for want of authentication', () => {
		expect(is_transient(gh_error('gh auth login', { cause: { exitCode: 4 } }))).toBe(false)
	})

	it('does not retry an error gh never answered with', () => {
		expect(is_transient(new Error('gh CLI is not installed.'))).toBe(false)
	})
})

// joshuafolkken/kit#9420: a setup gh cannot work from is final at once, even for a read.
describe('gh_retry — a setup failure is final', () => {
	it('does not retry a remote gh maps to no GitHub host, which no wait changes', () => {
		expect(is_transient(gh_error(NO_GITHUB_HOST))).toBe(false)
	})

	it('does not retry a missing login gh names without its exit code', () => {
		expect(
			is_transient(gh_error('To get started with GitHub CLI, please run:  gh auth login')),
		).toBe(false)
	})

	it('rejects a read on no GitHub host after one call, with no retry note', async () => {
		const no_host = gh_error(NO_GITHUB_HOST)
		const request = failing_then([no_host])
		const recorded = hooks()

		await expect(with_read_retry(request, recorded)).rejects.toBe(no_host)
		expect(request).toHaveBeenCalledTimes(1)
		expect(recorded.notes).toEqual([])
	})

	it('still retries a read that got no answer from GitHub', async () => {
		const request = failing_then([gh_error(NO_ANSWER)])
		const recorded = hooks()

		await expect(with_read_retry(request, recorded)).resolves.toBe(OK)
		expect(recorded.waits).toEqual([RETRY_DELAYS_MS[0]])
	})
})
