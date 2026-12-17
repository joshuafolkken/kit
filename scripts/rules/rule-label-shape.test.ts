import { agent_provider } from '#scripts/agent/agent-provider'
import { agent_role_profile } from '#scripts/agent/agent-role-profile'
import { hook_ledger } from '#scripts/hooks/hook-ledger'
import { time_transcript_line } from '#scripts/time-runtime/time-transcript-line'
import { describe, expect, it } from 'vitest'
import { delivered_rules } from './delivered-rules'

// The hook ledger names a refusal by its label, the opening up to its first colon. A label past the
// ledger's cap is cut mid-word, an odd backtick count leaves a code span open in every report, and a
// model name splits one rule into a row per model whenever the investigation model changes.
const { ANTHROPIC_PROVIDER, OPENAI_PROVIDER } = agent_provider
const MODELS = [ANTHROPIC_PROVIDER, OPENAI_PROVIDER].map((provider) =>
	agent_role_profile.investigation_model(provider),
)
const LABELS = delivered_rules.MEASURED_RULES.map((rule) => ({
	id: rule.id,
	label: time_transcript_line.guard_from_refusal(rule.reason),
}))

function backticks_in(text: string): number {
	return text.split('`').length - 1
}

describe('the ledger label of every measured rule', () => {
	it.each(LABELS)('$id fits the ledger cap', ({ label }) => {
		expect(label.length).toBeLessThanOrEqual(hook_ledger.RULE_HEAD)
	})

	it.each(LABELS)('$id closes every code span it opens', ({ label }) => {
		expect(backticks_in(label) % 2).toBe(0)
	})

	it.each(LABELS)('$id names no investigation model', ({ label }) => {
		for (const model of MODELS) expect(label).not.toContain(model)
	})
})

// A key the hook writes is named again on read and matched by a demotion, so all three must agree.
describe('hook_ledger.rule_of caps the label on both branches', () => {
	const long_label = 'x'.repeat(hook_ledger.RULE_HEAD + 1)

	it('cuts a long opening label to the cap', () => {
		expect(hook_ledger.rule_of(`⛔ ${long_label}: body`)).toBe(
			long_label.slice(0, hook_ledger.RULE_HEAD),
		)
	})

	it('names a written key the same again on read', () => {
		const written = hook_ledger.rule_of(`⛔ ${long_label}: body`)

		expect(hook_ledger.rule_of(written)).toBe(written)
	})
})
