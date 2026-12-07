import { run_review } from '#scripts/run/review/run-review'
import { describe, expect, it } from 'vitest'
import { lane_chain_stop_cause } from './lane-chain-stop-cause'

// joshuafolkken/kit#9492: a `run:chain` stop is named by one identifier from its own fields, and the
// stops passed on by design are told from the ones worth removing.

const RUN_REVIEW = 'run:review'
const SHIP = 'ship'
const OTHER_EXIT_CODE = 7
const METRICS_GROWTH = 'metrics-growth'
const REVIEW_HANDOVER = 'review-handover'
const EXIT_OTHER = 'exit-other'

const { cause_of, is_handover } = lane_chain_stop_cause

describe('lane_chain_stop_cause.cause_of', () => {
	it('names a refusal by its kind', () => {
		expect(cause_of({ stage: 'metrics-totals', exit_code: 0, refusal: METRICS_GROWTH })).toBe(
			METRICS_GROWTH,
		)
	})

	it('names a hold with no refusal held', () => {
		expect(cause_of({ stage: 'review:selfcheck', exit_code: 0 })).toBe('held')
	})

	it('names run:review exit codes 2, 3 and 5 by what they mean', () => {
		expect(cause_of({ stage: RUN_REVIEW, exit_code: run_review.MOVED_EXIT_CODE })).toBe(
			'review-moved',
		)
		expect(cause_of({ stage: RUN_REVIEW, exit_code: run_review.UNPINNED_EXIT_CODE })).toBe(
			'review-unpinned',
		)
		expect(cause_of({ stage: RUN_REVIEW, exit_code: run_review.HANDOVER_EXIT_CODE })).toBe(
			REVIEW_HANDOVER,
		)
	})

	it('names exit 1 failed and any other exit code exit-other', () => {
		expect(cause_of({ stage: RUN_REVIEW, exit_code: 1 })).toBe('failed')
		expect(cause_of({ stage: SHIP, exit_code: 1 })).toBe('failed')
		expect(cause_of({ stage: SHIP, exit_code: OTHER_EXIT_CODE })).toBe(EXIT_OTHER)
	})

	it('reads review exit codes on the run:review stage only', () => {
		expect(cause_of({ stage: SHIP, exit_code: run_review.HANDOVER_EXIT_CODE })).toBe(EXIT_OTHER)
	})
})

describe('lane_chain_stop_cause.is_handover', () => {
	it('tells the hand-overs by design from the other causes', () => {
		expect(is_handover(METRICS_GROWTH)).toBe(true)
		expect(is_handover(REVIEW_HANDOVER)).toBe(true)
		expect(is_handover('failed')).toBe(false)
		expect(is_handover('held')).toBe(false)
		expect(is_handover('scoped-not-green')).toBe(false)
	})
})
