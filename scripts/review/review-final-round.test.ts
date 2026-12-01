import { git_common_directory } from '#scripts/git/git-common-directory'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { review_attest } from './review-attest'
import { review_checkout } from './review-checkout'
import { review_final_round } from './review-final-round'
import { review_round } from './review-round'
import { review_stamps } from './review-stamps'

// joshuafolkken/kit#9267: the owed or spent final round outlives the process and the brief.

const make_directory = temporary_directory('suite')
const REPOSITORY = make_directory('review-final-round-')
const LANE = '/lane/9267'
const OTHER_LANE = '/lane/other'
const ISSUE = 9267
const { OWED, SPENT } = review_final_round.STATE
const CHECKOUT = { root: LANE, branch: '9267-lane', head: 'head' }
const TAKEN_AT = '2026-12-01T00:00:00Z'

beforeEach(() => {
	vi.spyOn(git_common_directory, 'repository').mockReturnValue(REPOSITORY)
})

afterEach(() => {
	review_final_round.clear(ISSUE, LANE)
	vi.restoreAllMocks()
})

describe('review_final_round — the marker', () => {
	it.each([OWED, SPENT])('reads %s back from another checkout of the repository', (state) => {
		expect(review_final_round.mark(ISSUE, state, LANE)).toBe(true)
		expect(review_final_round.read(ISSUE, OTHER_LANE)).toBe(state)
		expect(review_final_round.is_owed(ISSUE, OTHER_LANE)).toBe(state === OWED)
	})

	it('replaces owed with spent, and clears either', () => {
		review_final_round.mark(ISSUE, OWED, LANE)
		review_final_round.mark(ISSUE, SPENT, LANE)
		expect(review_final_round.read(ISSUE, LANE)).toBe(SPENT)

		review_final_round.clear(ISSUE, LANE)
		expect(review_final_round.read(ISSUE, LANE)).toBeUndefined()
	})

	it('keeps each issue its own marker', () => {
		review_final_round.mark(ISSUE, SPENT, LANE)

		expect(review_final_round.read(ISSUE + 1, LANE)).toBeUndefined()
	})

	it('keeps nothing where there is no repository', () => {
		vi.mocked(git_common_directory.repository).mockReturnValue(undefined)

		expect(review_final_round.mark(ISSUE, OWED, LANE)).toBe(false)
		expect(review_final_round.read(ISSUE, LANE)).toBeUndefined()
	})
})

describe('review_final_round.grant', () => {
	it('removes a spent round', () => {
		review_final_round.mark(ISSUE, SPENT, LANE)
		review_final_round.grant(ISSUE, LANE)

		expect(review_final_round.read(ISSUE, LANE)).toBeUndefined()
	})

	it('leaves an owed round owed', () => {
		review_final_round.mark(ISSUE, OWED, LANE)
		review_final_round.grant(ISSUE, LANE)

		expect(review_final_round.is_owed(ISSUE, LANE)).toBe(true)
	})
})

interface RecordCase {
	is_vouched?: boolean
	is_attested?: boolean
	round?: '1' | '2'
	briefed_on?: string
}

function stub_checkout(): void {
	vi.spyOn(review_checkout, 'read_checkout').mockResolvedValue(CHECKOUT)
	vi.spyOn(review_stamps.reviewed_stamp, 'read').mockReturnValue({ files: {}, taken_at: TAKEN_AT })
}

function stub_record(record: RecordCase): void {
	const { is_vouched = false, is_attested = false, round = '1' } = record
	const { briefed_on = CHECKOUT.branch } = record

	stub_checkout()
	vi.spyOn(review_attest, 'is_vouched_on').mockReturnValue(is_vouched)
	vi.spyOn(review_attest, 'is_attested_on').mockReturnValue(is_attested)
	vi.spyOn(review_round, 'current').mockReturnValue(round)
	vi.spyOn(review_attest, 'read_pointer').mockReturnValue({ nonce: 'n', taken_at: TAKEN_AT })
	vi.spyOn(review_attest, 'read_expectation').mockReturnValue({ ...CHECKOUT, branch: briefed_on })
}

describe('review_final_round — whose record it is', () => {
	it.each<[string, RecordCase, boolean]>([
		['vouched for on this branch', { is_vouched: true }, true],
		['followed here by an open round-2 brief', { round: '2' }, true],
		['not attested here', {}, false],
		['followed by a round-2 brief of another branch', { round: '2', briefed_on: 'other' }, false],
	])('answers a record %s', async (_case, record, expected) => {
		stub_record(record)

		await expect(review_final_round.stands_here()).resolves.toBe(expected)
	})

	it('does not stand with no reviewed tree', async () => {
		stub_record({ is_vouched: true })
		vi.mocked(review_stamps.reviewed_stamp.read).mockReturnValue(undefined)

		await expect(review_final_round.stands_here()).resolves.toBe(false)
	})

	it.each<[string, RecordCase, boolean]>([
		['an unattested round-2 brief', { round: '2' }, true],
		['an attested round-2 brief', { round: '2', is_attested: true }, false],
		['an unattested round-1 brief', {}, false],
	])('reads whether round 2 is open: %s', async (_case, record, expected) => {
		stub_record(record)

		await expect(review_final_round.is_open_here()).resolves.toBe(expected)
	})
})
