import { git_command } from '#scripts/git/git-command'
import { issue_watch_gate } from '#scripts/issue/issue-watch-gate'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { review_attest } from './review-attest'
import { review_final_round } from './review-final-round'
import { review_spec_refusal } from './review-spec-refusal'

// joshuafolkken/kit#9267: a reused round 1 stays stale until the owed whole-change round 2 is briefed,
// so the interaction review due before it must not be refused over that staleness.

const ROOT = '/repo'
const STALE = 'the issue changed after the review was briefed'
const UNREAD = 'the issue has an update this run has not read'
const POINTER = { nonce: 'abcdef12', taken_at: '2026-12-01T00:00:00.000Z' }

beforeEach(() => {
	vi.spyOn(git_command, 'branch').mockResolvedValue('9267-lane')
	vi.spyOn(git_command, 'repository_root').mockResolvedValue(ROOT)
	vi.spyOn(issue_watch_gate, 'review_refusal_here').mockResolvedValue(STALE)
	vi.spyOn(issue_watch_gate, 'unread_refusal').mockResolvedValue(undefined)
	vi.spyOn(review_final_round, 'is_owed').mockReturnValue(true)
	vi.spyOn(review_attest, 'read_pointer').mockReturnValue(POINTER)
})

describe.each(['interaction_refusal', 'attest_refusal'] as const)(
	'review_spec_refusal.%s for the interaction review',
	(name) => {
		it('passes a stale round 1 while the whole-change round is owed', async () => {
			await expect(review_spec_refusal[name]()).resolves.toBeUndefined()
			expect(review_final_round.is_owed).toHaveBeenCalledWith(Number('9267'))
		})

		it('still refuses an update the run has not read', async () => {
			vi.mocked(issue_watch_gate.unread_refusal).mockResolvedValue(UNREAD)

			await expect(review_spec_refusal[name]()).resolves.toBe(UNREAD)
			expect(issue_watch_gate.unread_refusal).toHaveBeenCalledWith(ROOT)
		})

		it('refuses a stale round 1 when no final round is owed', async () => {
			vi.mocked(review_final_round.is_owed).mockReturnValue(false)

			await expect(review_spec_refusal[name]()).resolves.toBe(STALE)
		})

		it('refuses a stale round 1 on a branch that names no issue', async () => {
			vi.mocked(git_command.branch).mockResolvedValue('main')

			await expect(review_spec_refusal[name]()).resolves.toBe(STALE)
		})
	},
)

describe('review_spec_refusal.attest_refusal for the final round', () => {
	it('keeps the full refusal while the round is owed, with no interaction slot open', async () => {
		vi.mocked(review_attest.read_pointer).mockReturnValue(undefined)

		await expect(review_spec_refusal.attest_refusal()).resolves.toBe(STALE)
		expect(review_attest.read_pointer).toHaveBeenCalledWith(
			ROOT,
			review_attest.REVIEW_SLOT.INTERACTION,
		)
	})
})
