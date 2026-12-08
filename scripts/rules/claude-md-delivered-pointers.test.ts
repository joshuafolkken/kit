import { read_unwrapped } from '#scripts/document/ai-document-fixture'
import { describe, expect, it } from 'vitest'
import { delivered_rules } from './delivered-rules'

// joshuafolkken/kit#9570: CLAUDE.md keeps only a pointer to a hook-delivered rule, naming the rule's
// id; a renamed or removed id would leave the resident line pointing at a rule nothing delivers.
const HOOK_DELIVERED_ID = /Hook-delivered \(`([a-z-]+)`\)/gu

function pointed_rule_ids(): Array<string> {
	return [...read_unwrapped('CLAUDE.md').matchAll(HOOK_DELIVERED_ID)].map((match) => match[1] ?? '')
}

describe('CLAUDE.md — hook-delivered pointers', () => {
	it('names at least one delivered rule by id', () => {
		expect(pointed_rule_ids()).not.toHaveLength(0)
	})

	it.each(pointed_rule_ids())('points at %s, a rule the hook delivers', (rule_id) => {
		const ids = delivered_rules.DELIVERED_RULES.map((rule) => rule.id)

		expect(ids).toContain(rule_id)
	})
})
