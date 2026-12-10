import { lane_implement_signals_record } from '#scripts/lane/lane-implement-signals-record'
import { lane_ledger_write_chain_stage } from '#scripts/lane/lane-ledger-write-chain-stage'
import { lane_phase } from '#scripts/lane/lane-phase'
import { review_lane_handover } from '#scripts/review/review-lane-handover'
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { run_chain, type ChainStage, type StageRunner } from './run-chain'
import { run_chain_join } from './run-chain-join'

const ISSUE = '9422'
const RUN_REVIEW = 'run:review'
const CHECK_RELATED = 'check:related'
const STOP_EXIT = 2
// Stands in for the metrics stage `run_chain_gates.opening` inserts after check:related: no phase.
const METRICS_TOTALS = 'metrics-totals'
const UNMARKED: ChainStage = { name: METRICS_TOTALS, argv: [METRICS_TOTALS], next: () => '' }

function passing(): StageRunner {
	return vi.fn<StageRunner>(async () => ({ code: 0, out: '' }))
}

function stopping_at(name: string): StageRunner {
	return vi.fn<StageRunner>(async (argv) => ({ code: argv[0] === name ? STOP_EXIT : 0, out: '' }))
}

function spy_signals(): MockInstance<typeof lane_implement_signals_record.record> {
	return vi.spyOn(lane_implement_signals_record, 'record').mockResolvedValue(undefined)
}

function spy_marks(): MockInstance<typeof lane_phase.mark_phase> {
	vi.spyOn(lane_ledger_write_chain_stage, 'record_chain_stage').mockResolvedValue(undefined)
	spy_signals()

	return vi.spyOn(lane_phase, 'mark_phase').mockResolvedValue(undefined)
}

afterEach(() => {
	vi.restoreAllMocks()
})

// joshuafolkken/kit#9422: run:chain marks the board phase each stage group reaches.
describe('run_chain — the lane-phase marks before the review', () => {
	it('marks gate as the checks start and review as run:review starts, once each', async () => {
		const mark = spy_marks()

		await run_chain.run_stages(run_chain.review_stages([], false), ISSUE, vi.fn(), passing())

		expect(mark.mock.calls).toStrictEqual([
			[ISSUE, 'gate'],
			[ISSUE, 'review'],
		])
	})

	// joshuafolkken/kit#9608: a lane child reaches the gate through run:chain, never run:step's gate.
	it('records the implement signals once, as the gate phase is marked', async () => {
		spy_marks()
		const signals = spy_signals()

		await run_chain.run_stages(run_chain.review_stages([], false), ISSUE, vi.fn(), passing())

		expect(signals.mock.calls).toStrictEqual([[ISSUE]])
	})

	it('marks gate once across a stage with no phase between gate stages', async () => {
		const mark = spy_marks()
		const stages = run_chain
			.review_stages([], false)
			.flatMap((stage) => (stage.name === CHECK_RELATED ? [stage, UNMARKED] : [stage]))

		await run_chain.run_stages(stages, ISSUE, vi.fn(), passing())

		expect(mark.mock.calls).toStrictEqual([
			[ISSUE, 'gate'],
			[ISSUE, 'review'],
		])
	})
})

describe('run_chain — the lane-phase marks from the review on', () => {
	it('marks review alone on a rerun from run:review', async () => {
		const mark = spy_marks()
		const stages = run_chain.stages_from(run_chain.review_stages([], false), RUN_REVIEW) ?? []

		await run_chain.run_stages(stages, ISSUE, vi.fn(), passing())

		expect(mark.mock.calls).toStrictEqual([[ISSUE, 'review']])
	})

	// joshuafolkken/kit#9608: signals read after the review fixes would count the fixes as implement.
	it('records no implement signals on a rerun from run:review', async () => {
		spy_marks()
		const signals = spy_signals()
		const stages = run_chain.stages_from(run_chain.review_stages([], false), RUN_REVIEW) ?? []

		await run_chain.run_stages(stages, ISSUE, vi.fn(), passing())

		expect(signals).not.toHaveBeenCalled()
	})

	it('marks review as the --join half starts', async () => {
		const mark = spy_marks()

		vi.spyOn(review_lane_handover, 'is_reopen_refused').mockResolvedValue(false)
		const stages = run_chain_join.join_stages(ISSUE, false)

		await run_chain.run_stages(stages, ISSUE, vi.fn(), stopping_at(RUN_REVIEW))

		expect(mark.mock.calls).toStrictEqual([[ISSUE, 'review']])
	})
})
