import { afterEach, describe, expect, it } from 'vitest'
import { refusal_rule_id } from './refusal-rule-id'

// joshuafolkken/kit#9893: the per-process map from a refusal text to the rule id that produced it.

const REASON = '⛔ batch: one call'
const ID = 'turn-batching'

afterEach(() => {
	refusal_rule_id.clear()
})

describe('refusal_rule_id', () => {
	it('reads back the id noted for a refusal text', () => {
		refusal_rule_id.note(REASON, ID)

		expect(refusal_rule_id.of(REASON)).toBe(ID)
	})

	it('reads no id for a text no rule noted', () => {
		expect(refusal_rule_id.of(REASON)).toBeUndefined()
	})

	it('forgets every noted id on clear', () => {
		refusal_rule_id.note(REASON, ID)
		refusal_rule_id.clear()

		expect(refusal_rule_id.of(REASON)).toBeUndefined()
	})
})
