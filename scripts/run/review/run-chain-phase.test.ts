import { lane_ledger_write_chain_stage } from '#scripts/lane/lane-ledger-write-chain-stage'
import { lane_phase } from '#scripts/lane/lane-phase'
import { review_lane_handover } from '#scripts/review/review-lane-handover'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { run_chain, type StageRunner } from './run-chain'
import { run_chain_join } from './run-chain-join'

const ISSUE = '9422'
const RUN_REVIEW = 'run:review'
const STOP_EXIT = 2

function passing(): StageRunner {
	return vi.fn<StageRunner>(async () => ({ code: 0, out: '' }))
}

function stopping_at(name: string): StageRunner {
	return vi.fn<StageRunner>(async (argv) => ({ code: argv[0] === name ? STOP_EXIT : 0, out: '' }))
}

// joshuafolkken/kit#9422: run:chain marks the board phase each stage group reaches.
describe('run_chain — the lane-phase marks', () => {
	let mark: MockInstance<typeof lane_phase.mark_phase>

	beforeEach(() => {
		mark = vi.spyOn(lane_phase, 'mark_phase').mockResolvedValue(undefined)
		vi.spyOn(lane_ledger_write_chain_stage, 'record_chain_stage').mockResolvedValue(undefined)
	})

	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('marks gate as the checks start and review as run:review starts, once each', async () => {
		await run_chain.run_stages(run_chain.review_stages([], false), ISSUE, vi.fn(), passing())

		expect(mark.mock.calls).toStrictEqual([
			[ISSUE, 'gate'],
			[ISSUE, 'review'],
		])
	})

	it('marks review alone on a rerun from run:review', async () => {
		const stages = run_chain.stages_from(run_chain.review_stages([], false), RUN_REVIEW) ?? []

		await run_chain.run_stages(stages, ISSUE, vi.fn(), passing())

		expect(mark.mock.calls).toStrictEqual([[ISSUE, 'review']])
	})

	it('marks review as the --join half starts', async () => {
		vi.spyOn(review_lane_handover, 'is_reopen_refused').mockResolvedValue(false)
		const stages = run_chain_join.join_stages(ISSUE, false)

		await run_chain.run_stages(stages, ISSUE, vi.fn(), stopping_at(RUN_REVIEW))

		expect(mark.mock.calls).toStrictEqual([[ISSUE, 'review']])
	})
})
