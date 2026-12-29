import { describe, expect, it } from 'vitest'
import { cost_unpriced } from './cost-unpriced'
import { cost_usage, type UsageRecord } from './cost-usage'

const UNPRICED_MODEL = 'claude-imaginary-9'
const PRICED_MODEL = 'claude-opus-5-6'
const TOKENS = 1500

function record(model: string): UsageRecord {
	return {
		request_id: model,
		model,
		branch: 'main',
		at_ms: undefined,
		totals: { ...cost_usage.EMPTY_TOTALS, input_tokens: 1000, output_tokens: 500 },
	}
}

const ROW = { model: UNPRICED_MODEL, requests: 1, tokens: TOKENS }

describe('cost_unpriced', () => {
	it('counts only the models the price table lacks', () => {
		const records = [record(UNPRICED_MODEL), record(PRICED_MODEL)]

		expect(cost_unpriced.unpriced_of(records)).toStrictEqual([ROW])
	})

	it('merges the counts of one model taken per session, keeping the others apart', () => {
		const other = { ...ROW, model: 'claude-imaginary-10' }

		expect(cost_unpriced.merged([ROW, other, ROW])).toStrictEqual([
			{ model: UNPRICED_MODEL, requests: 2, tokens: 3000 },
			other,
		])
	})

	it('prints one line naming the models, and none when every request was priced', () => {
		expect(cost_unpriced.lines([ROW])).toStrictEqual([
			`unpriced: ${UNPRICED_MODEL} — 1 requests / 1,500 tokens; totals are a lower bound`,
		])
		expect(cost_unpriced.lines([])).toStrictEqual([])
	})
})
