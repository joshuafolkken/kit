import { gh_author_association } from '#scripts/gh/gh-author-association'
import { git_gh_conditional } from '#scripts/gh/git-gh-conditional'
import { git_gh_etag_read } from '#scripts/gh/git-gh-etag-read'
import { shared_cache_fixture } from '#scripts/josh/shared-cache-fixture'
import { lane_early_push_count } from '#scripts/lane/lane-early-push-count'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { issue_observation_fixture as fixture } from './issue-observation-fixture'
import { issue_observation_gate } from './issue-observation-gate'
import { issue_observation_prime } from './issue-observation-prime'
import { issue_sample_prime } from './issue-sample-prime'

const COMMENT_PATH = 'repos/joshuafolkken/kit/issues/comments/123'
const ETAG = 'W/"comment"'

beforeEach(() => {
	shared_cache_fixture.keep_in_memory()
})

afterEach(() => {
	vi.restoreAllMocks()
	issue_observation_gate.reset()
})

function serve_comment(): void {
	vi.spyOn(git_gh_etag_read, 'read').mockResolvedValue(
		JSON.stringify({
			body: fixture.comment(fixture.KEYS),
			html_url: fixture.URL,
			author_association: 'OWNER',
			user: { login: 'owner' },
		}),
	)
}

it('primes observation facts through the existing shared primer without a merge condition', async () => {
	serve_comment()
	await issue_sample_prime.prime([fixture.body()])
	expect(issue_observation_gate.wait_of(fixture.body())).toBeUndefined()
	expect(git_gh_etag_read.read).toHaveBeenCalledWith(COMMENT_PATH)
})

// joshuafolkken/kit#7618: the comment read goes through the ETag layer, so an unchanged comment
// answers from the kept body.
it('reads an unchanged evidence comment from the previous body on a 304', async () => {
	const body = JSON.stringify({
		body: fixture.comment(fixture.KEYS),
		html_url: fixture.URL,
		author_association: 'OWNER',
		user: { login: 'owner' },
	})
	const conditional = vi
		.spyOn(git_gh_conditional, 'read_conditional')
		.mockResolvedValueOnce({ kind: 'changed', etag: ETAG, body })
		.mockResolvedValueOnce({ kind: 'unchanged' })

	await issue_observation_prime.prime([fixture.body()])
	issue_observation_gate.reset()
	await issue_observation_prime.prime([fixture.body()])
	expect(issue_observation_gate.wait_of(fixture.body())).toBeUndefined()
	expect(conditional).toHaveBeenLastCalledWith(COMMENT_PATH, ETAG, undefined)
})

it('reads each source once per prime and rechecks previously satisfied evidence', async () => {
	const read = vi.fn().mockResolvedValue(fixture.comment(fixture.KEYS))

	await issue_observation_prime.prime([fixture.body(), fixture.body()], read)
	expect(read).toHaveBeenCalledOnce()
	read.mockRejectedValue(new Error('offline'))
	await issue_observation_prime.prime([fixture.body()], read)
	expect(issue_observation_gate.wait_of(fixture.body())?.reason).toContain('unread')
})

const LEDGER_BODY = fixture.ledger_body(lane_early_push_count.MULTI_SLOT_EARLY_PUSH)
const MULTI_SLOT_PUSH = {
	kind: 'early-push',
	at: '2026-11-14T00:00:00.000Z',
	source: 'review',
	result: 'pushed',
	slots: 2,
} as const

it('primes the ledger sample a declaration names', async () => {
	const read = vi.fn().mockResolvedValue(fixture.comment([]))

	await issue_observation_prime.prime([LEDGER_BODY], read, async () => [])
	expect(issue_observation_gate.wait_of(LEDGER_BODY)?.reason).toContain('required')
	await issue_observation_prime.prime([LEDGER_BODY], read, async () => [MULTI_SLOT_PUSH])
	expect(issue_observation_gate.wait_of(LEDGER_BODY)).toBeUndefined()
})

it('reads no ledger without a ledger condition, and counts nothing on a failed read', async () => {
	const read = vi.fn().mockResolvedValue(fixture.comment([]))
	const ledger = vi.fn().mockRejectedValue(new Error('unreadable'))

	await issue_observation_prime.prime([fixture.body()], read, ledger)
	expect(ledger).not.toHaveBeenCalled()
	await issue_observation_prime.prime([LEDGER_BODY], read, ledger)
	expect(issue_observation_gate.wait_of(LEDGER_BODY)?.reason).toContain('required')
})

it('withholds an unreadable or untrusted evidence comment', async () => {
	serve_comment()
	vi.spyOn(gh_author_association, 'is_trusted').mockResolvedValue(false)
	await issue_observation_prime.prime([fixture.body()])
	expect(issue_observation_gate.wait_of(fixture.body())?.reason).toContain('unread')
	vi.mocked(git_gh_etag_read.read).mockResolvedValue('invalid json')
	await issue_observation_prime.prime([fixture.body()])
	expect(issue_observation_gate.wait_of(fixture.body())?.reason).toContain('unread')
})
