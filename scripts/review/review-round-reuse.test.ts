import { beforeEach, describe, expect, it, vi } from 'vitest'
import { review_round_reuse } from './review-round-reuse'

const { check_mock, refusal_mock, stopped_on_mock, movement_mock } = vi.hoisted(() => ({
	check_mock: vi.fn(),
	refusal_mock: vi.fn(),
	stopped_on_mock: vi.fn(),
	movement_mock: vi.fn(),
}))

const final_round = vi.hoisted(() => ({
	is_open_here: vi.fn(),
	is_owed: vi.fn(),
	stands_here: vi.fn(),
}))

vi.mock('./review-final-round', () => ({ review_final_round: final_round }))

vi.mock('./review-record', () => ({ review_record: { check: check_mock } }))

vi.mock('./review-reviewed-tree', () => ({
	review_reviewed_tree: {
		MOVEMENT: { DELTA: 'delta', HELD: 'held', UNSETTLED: 'unsettled' },
		is_stopped_on: stopped_on_mock,
		standing_here: movement_mock,
	},
}))

vi.mock('#scripts/issue/issue-watch-gate', () => ({
	issue_watch_gate: { review_refusal_here: refusal_mock },
}))

const ISSUE = 4763
const REFUSAL = 'the issue changed after the brief'
const STALE_CAUSE = "the issue changed after the recorded round's brief"
const UNFINISHED_CAUSE = 'its final round was opened and did not finish'
const { REUSE } = review_round_reuse

beforeEach(() => {
	final_round.is_open_here.mockReset().mockResolvedValue(false)
	final_round.is_owed.mockReset().mockReturnValue(false)
	final_round.stands_here.mockReset().mockResolvedValue(true)
})

describe('review_round_reuse.is_reusable', () => {
	beforeEach(() => {
		check_mock.mockReset().mockResolvedValue({ status: 'ok' })
		stopped_on_mock.mockReset().mockReturnValue(false)
		movement_mock.mockReset().mockResolvedValue({ movement: 'held' })
	})

	it('reuses a recorded round while the tree holds still', async () => {
		expect(await review_round_reuse.is_reusable(ISSUE, false)).toBe(true)
	})

	// joshuafolkken/kit#4878: round 2 reads the moved files; round 1 is not run twice.
	it('reuses a recorded round once only files round 2 reads moved', async () => {
		movement_mock.mockResolvedValue({ movement: 'delta' })

		expect(await review_round_reuse.is_reusable(ISSUE, false)).toBe(true)
	})

	it('does not reuse a recorded round once a move round 2 would not read', async () => {
		movement_mock.mockResolvedValue({ movement: 'unsettled' })

		expect(await review_round_reuse.is_reusable(ISSUE, false)).toBe(false)
	})

	it("reuses the ship's own stopped round 1 however the tree moved", async () => {
		movement_mock.mockResolvedValue({ movement: 'unsettled' })
		stopped_on_mock.mockReturnValue(true)

		expect(await review_round_reuse.is_reusable(ISSUE, false)).toBe(true)
	})

	it('never reuses a round of another checkout on an issue that changed', async () => {
		final_round.stands_here.mockResolvedValue(false)

		expect(await review_round_reuse.is_reusable(ISSUE, true)).toBe(false)
	})

	it('never reuses a round that is not recorded', async () => {
		check_mock.mockResolvedValue({ status: 'missing' })

		expect(await review_round_reuse.is_reusable(ISSUE, false)).toBe(false)
	})
})

describe('review_round_reuse.reuse_here', () => {
	beforeEach(() => {
		check_mock.mockReset().mockResolvedValue({ status: 'ok' })
		stopped_on_mock.mockReset().mockReturnValue(false)
		refusal_mock.mockReset().mockResolvedValue(undefined)
	})

	it.each([
		['held', false, REUSE.HELD],
		['delta', false, REUSE.DELTA],
		['unsettled', true, REUSE.DELTA],
		['unsettled', false, REUSE.AGAIN],
	])(
		'answers the ship outcome on a %s tree (stopped: %s)',
		async (movement, is_stopped, expected) => {
			movement_mock.mockResolvedValue({ movement })
			stopped_on_mock.mockReturnValue(is_stopped)

			expect(await review_round_reuse.reuse_here(ISSUE)).toBe(expected)
		},
	)

	// joshuafolkken/kit#9267: the final round reads everything, so a move merged from main costs nothing.
	it('answers whole on a stale issue without asking what moved', async () => {
		movement_mock.mockReset().mockResolvedValue({ movement: 'unsettled' })
		refusal_mock.mockResolvedValue(REFUSAL)

		expect(await review_round_reuse.reuse_here(ISSUE)).toBe(REUSE.WHOLE)
		expect(movement_mock).not.toHaveBeenCalled()
	})

	it('answers again on a stale issue with no recorded round', async () => {
		check_mock.mockResolvedValue({ status: 'missing' })
		refusal_mock.mockResolvedValue(REFUSAL)

		expect(await review_round_reuse.reuse_here(ISSUE)).toBe(REUSE.AGAIN)
		expect(final_round.stands_here).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#9267: a brief minted between the rounds clears the staleness, not the final round.
describe('review_round_reuse.answer_here — an unfinished final round on a fresh issue', () => {
	beforeEach(() => {
		check_mock.mockReset().mockResolvedValue({ status: 'ok' })
		refusal_mock.mockReset().mockResolvedValue(undefined)
		movement_mock.mockReset().mockResolvedValue({ movement: 'unsettled' })
	})

	it.each([
		['an owed marker', true, false],
		['an unattested round-2 brief', false, true],
	])('answers whole on %s', async (_label, is_owed, is_open) => {
		final_round.is_owed.mockReturnValue(is_owed)
		final_round.is_open_here.mockResolvedValue(is_open)

		expect(await review_round_reuse.answer_here(ISSUE)).toStrictEqual({
			reuse: REUSE.WHOLE,
			cause: UNFINISHED_CAUSE,
		})
	})

	it('answers again when the owed round follows a record of another checkout', async () => {
		final_round.is_owed.mockReturnValue(true)
		final_round.stands_here.mockResolvedValue(false)

		expect(await review_round_reuse.reuse_here(ISSUE)).toBe(REUSE.AGAIN)
	})
})

// joshuafolkken/kit#4941: `review:record --check` prints the cause of `again`, not every condition.
describe('review_round_reuse.answer_here — the cause', () => {
	const MOVE_CAUSE = 'docs/a.md moved where round 2 does not read'

	beforeEach(() => {
		check_mock.mockReset().mockResolvedValue({ status: 'ok' })
		stopped_on_mock.mockReset().mockReturnValue(false)
		refusal_mock.mockReset().mockResolvedValue(undefined)
		movement_mock.mockReset().mockResolvedValue({ movement: 'held' })
	})

	it('names the stale issue', async () => {
		refusal_mock.mockResolvedValue(REFUSAL)

		expect(await review_round_reuse.answer_here(ISSUE)).toStrictEqual({
			reuse: REUSE.WHOLE,
			cause: STALE_CAUSE,
		})
	})

	it('names a round that is not recorded', async () => {
		check_mock.mockResolvedValue({ status: 'missing' })

		expect(await review_round_reuse.answer_here(ISSUE)).toStrictEqual({
			reuse: REUSE.AGAIN,
			cause: 'no review round is recorded for this issue',
		})
	})

	it('passes the cause of an unsettled tree through', async () => {
		movement_mock.mockResolvedValue({ movement: 'unsettled', cause: MOVE_CAUSE })

		expect(await review_round_reuse.answer_here(ISSUE)).toStrictEqual({
			reuse: REUSE.AGAIN,
			cause: MOVE_CAUSE,
		})
	})

	it('carries no cause on a reused round', async () => {
		expect(await review_round_reuse.answer_here(ISSUE)).toStrictEqual({ reuse: REUSE.HELD })
	})
})

// joshuafolkken/kit#5662: the moves no round reads ride on the reuse to the ship's reason line.
describe('review_round_reuse.answer_here — the note', () => {
	const NOTE = 'passed over documentation, a prompt or an inert path no round executes: docs/a.md'

	beforeEach(() => {
		check_mock.mockReset().mockResolvedValue({ status: 'ok' })
		stopped_on_mock.mockReset().mockReturnValue(false)
		refusal_mock.mockReset().mockResolvedValue(undefined)
	})

	it.each([
		['held', REUSE.HELD],
		['delta', REUSE.DELTA],
	])('carries the standing note on a %s reuse', async (movement, reuse) => {
		movement_mock.mockResolvedValue({ movement, note: NOTE })

		expect(await review_round_reuse.answer_here(ISSUE)).toStrictEqual({ reuse, note: NOTE })
	})
})

// joshuafolkken/kit#5791: a synced document git could not carry is passed over, a synced runtime file
// still reviews round 1 again.
describe('review_round_reuse.answer_here — a covered path the default branch changed', () => {
	const DOC_NOTE =
		'passed over documentation, a prompt or an inert path no round executes: docs/josh-commands.md'
	const SYNCED_CAUSE = 'the default branch changed a file the round covers: a.ts'

	beforeEach(() => {
		check_mock.mockReset().mockResolvedValue({ status: 'ok' })
		stopped_on_mock.mockReset().mockReturnValue(false)
		refusal_mock.mockReset().mockResolvedValue(undefined)
	})

	it('reuses round 1 with the passed-over document as its reason', async () => {
		movement_mock.mockResolvedValue({ movement: 'held', note: DOC_NOTE })

		expect(await review_round_reuse.answer_here(ISSUE)).toStrictEqual({
			reuse: REUSE.HELD,
			note: DOC_NOTE,
		})
	})

	it('reviews round 1 again on a synced runtime file', async () => {
		movement_mock.mockResolvedValue({ movement: 'unsettled', cause: SYNCED_CAUSE })

		expect(await review_round_reuse.answer_here(ISSUE)).toStrictEqual({
			reuse: REUSE.AGAIN,
			cause: SYNCED_CAUSE,
		})
	})
})

describe('review_round_reuse.is_stale_here', () => {
	it('is stale when josh followup would refuse the review', async () => {
		refusal_mock.mockResolvedValue(REFUSAL)

		expect(await review_round_reuse.is_stale_here()).toBe(true)
	})

	it('is fresh when there is no refusal', async () => {
		refusal_mock.mockResolvedValue(undefined)

		expect(await review_round_reuse.is_stale_here()).toBe(false)
	})

	it('reads a refusal that could not be read as fresh, as the ship probe always has', async () => {
		refusal_mock.mockRejectedValue(new Error('gh unavailable'))

		expect(await review_round_reuse.is_stale_here()).toBe(false)
	})
})

describe('review_round_reuse.is_reusable_here', () => {
	beforeEach(() => {
		check_mock.mockReset().mockResolvedValue({ status: 'ok' })
		stopped_on_mock.mockReset().mockReturnValue(true)
		movement_mock.mockReset().mockResolvedValue({ movement: 'held' })
	})

	it('reuses a recorded round on a fresh issue', async () => {
		refusal_mock.mockResolvedValue(undefined)

		expect(await review_round_reuse.is_reusable_here(ISSUE)).toBe(true)
	})

	it('reads the staleness here, so a round the issue changed after is still reused', async () => {
		refusal_mock.mockResolvedValue(REFUSAL)

		expect(await review_round_reuse.is_reusable_here(ISSUE)).toBe(true)
		expect(movement_mock).not.toHaveBeenCalled()
	})
})
