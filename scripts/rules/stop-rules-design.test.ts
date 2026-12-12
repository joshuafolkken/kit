import { describe, expect, it } from 'vitest'
import { design_stop } from './design-consultation'
import { stop_rules } from './stop-rules'
import { stop_rules_fixture } from './stop-rules-fixture'

const { context } = stop_rules_fixture
const DECIDED = 'Auto-decided: `a` over `b` because `c`.'
const DESIGN_AGENT = 'design-consultant'

describe('stop_outcome design consultation', () => {
	it('sends the design reason when a decision has no design-unit dispatch', () => {
		const outcome = stop_rules.stop_outcome(context({ design_consulted: false, message: DECIDED }))

		expect(outcome.reason).toContain(design_stop.reason())
	})

	it('is quiet once the unit was consulted, or with no signal', () => {
		const consulted = stop_rules.stop_outcome(context({ message: DECIDED }))
		const plain = stop_rules.stop_outcome(context({ design_consulted: false, message: 'done' }))

		expect(consulted.reason ?? '').not.toContain(DESIGN_AGENT)
		expect(plain.reason ?? '').not.toContain(DESIGN_AGENT)
	})
})

const TIMESTAMP = '2026-12-12T00:00:00.000Z'
const MAIN_MODEL = 'claude-opus-5-5'

function user_line(content: string, origin?: string): string {
	const message = { role: 'user', content }
	const kind = origin === undefined ? {} : { origin: { kind: origin } }

	return JSON.stringify({ type: 'user', timestamp: TIMESTAMP, message, ...kind })
}

function assistant_line(block: Record<string, unknown>): string {
	const message = { model: MAIN_MODEL, content: [block] }

	return JSON.stringify({ type: 'assistant', timestamp: TIMESTAMP, message })
}

const DISPATCH = assistant_line({
	type: 'tool_use',
	id: 'toolu_1',
	name: 'Agent',
	input: { subagent_type: DESIGN_AGENT, model: 'fable', prompt: 'weigh it' },
})
const TABLE_REPLY = assistant_line({ type: 'text', text: '| 案 | 推奨と理由 |' })
const ASKED = user_line('設計: layout')

describe('design_stop.is_consulted across a hand-back', () => {
	it('counts the dispatch before a design-consultant hand-back that opened this turn', () => {
		const hand_back = user_line('design-consultant: recommend A', 'peer')
		const tail = [ASKED, DISPATCH, hand_back, TABLE_REPLY].join('\n')

		expect(design_stop.is_consulted(tail, {})).toBe(true)
	})

	it('does not count a dispatch from before the person’s next prompt', () => {
		const tail = [ASKED, DISPATCH, user_line('設計: other'), TABLE_REPLY].join('\n')

		expect(design_stop.is_consulted(tail, {})).toBe(false)
	})
})
