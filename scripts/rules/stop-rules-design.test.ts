import { describe, expect, it } from 'vitest'
import { design_consultation } from './design-consultation'
import { stop_rules } from './stop-rules'
import { stop_rules_fixture } from './stop-rules-fixture'

const { context } = stop_rules_fixture
const DECIDED = 'Auto-decided: `a` over `b` because `c`.'
const DESIGN_AGENT = 'design-consultant'

describe('stop_outcome design consultation', () => {
	it('sends the design reason when a decision has no design-unit dispatch', () => {
		const outcome = stop_rules.stop_outcome(context({ design_consulted: false, message: DECIDED }))

		expect(outcome.reason).toContain(design_consultation.reason())
	})

	it('is quiet once the unit was consulted, or with no signal', () => {
		const consulted = stop_rules.stop_outcome(context({ message: DECIDED }))
		const plain = stop_rules.stop_outcome(context({ design_consulted: false, message: 'done' }))

		expect(consulted.reason ?? '').not.toContain(DESIGN_AGENT)
		expect(plain.reason ?? '').not.toContain(DESIGN_AGENT)
	})
})
