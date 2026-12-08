import { lane_ledger_write } from '#scripts/lane/lane-ledger-write'
import { review_final_round } from '#scripts/review/review-final-round'
import { review_post_conflict } from '#scripts/review/review-post-conflict'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_ship_whole_round } from './run-ship-whole-round'

const ISSUE = '9267'
const REUSED = { reuse: 'whole', cause: 'the issue changed' } as const
const { OWED, SPENT } = review_final_round.STATE

beforeEach(() => {
	vi.spyOn(review_final_round, 'read').mockReturnValue(undefined)
	vi.spyOn(review_final_round, 'mark').mockReturnValue(true)
	vi.spyOn(review_final_round, 'clear').mockReturnValue(undefined)
	vi.spyOn(review_post_conflict, 'is_post_conflict').mockResolvedValue(false)
	vi.spyOn(lane_ledger_write, 'record_round_one').mockResolvedValue(undefined)
})

// joshuafolkken/kit#9267: a stale round 1 stands, and round 2 owes the whole change.
describe('run_ship_whole_round.open', () => {
	it.each([undefined, OWED])('owes the final round from %s, writing no ledger row', (state) => {
		vi.mocked(review_final_round.read).mockReturnValue(state)

		expect(run_ship_whole_round.open(ISSUE, REUSED)).toMatchObject({ code: 0, is_skipped: true })
		expect(review_final_round.mark).toHaveBeenCalledWith(Number(ISSUE), OWED)
		expect(lane_ledger_write.record_round_one).not.toHaveBeenCalled()
	})

	it('holds the ship once the final round is spent, naming the way out', () => {
		vi.mocked(review_final_round.read).mockReturnValue(SPENT)

		const result = run_ship_whole_round.open(ISSUE, REUSED)

		expect(result).toMatchObject({ code: 1, cause: 'check' })
		expect(result.out).toContain(`pnpm josh run:park ${ISSUE} --clear`)
		expect(result.out).toContain(`親（pnpm josh run:park ${ISSUE} --clear）`)
		expect(review_final_round.mark).not.toHaveBeenCalled()
	})

	it('fails when the owed round could not be kept', () => {
		vi.mocked(review_final_round.mark).mockReturnValue(false)

		expect(run_ship_whole_round.open(ISSUE, REUSED)).toMatchObject({ code: 1, cause: 'check' })
	})
})

// Round 1 run again must not count the cap anew.
describe('run_ship_whole_round.rerun_refusal', () => {
	it.each([undefined, OWED])(
		'lets round 1 run again from %s, clearing the marker',
		async (state) => {
			vi.mocked(review_final_round.read).mockReturnValue(state)

			await expect(run_ship_whole_round.rerun_refusal(ISSUE)).resolves.toBeUndefined()
			expect(review_final_round.clear).toHaveBeenCalledWith(Number(ISSUE))
		},
	)

	it('holds a spent cap and keeps its marker', async () => {
		vi.mocked(review_final_round.read).mockReturnValue(SPENT)

		const result = await run_ship_whole_round.rerun_refusal(ISSUE)

		expect(result).toMatchObject({ code: 1, cause: 'check' })
		expect(result?.out).toContain('lets both rounds run again')
		expect(review_final_round.clear).not.toHaveBeenCalled()
	})

	it('lets a resolved merge conflict be reviewed outside a spent cap', async () => {
		vi.mocked(review_final_round.read).mockReturnValue(SPENT)
		vi.mocked(review_post_conflict.is_post_conflict).mockResolvedValue(true)

		await expect(run_ship_whole_round.rerun_refusal(ISSUE)).resolves.toBeUndefined()
		expect(review_final_round.clear).not.toHaveBeenCalled()
	})
})
