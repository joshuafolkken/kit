import { describe, expect, it } from 'vitest'
import { subagent_model_notice } from './subagent-model-notice'

const { notice } = subagent_model_notice
const FABLE = 'claude-fable-5-2'

function payload(tool_input: unknown, tool_response: unknown): string {
	return JSON.stringify({ tool_name: 'Agent', tool_input, tool_response })
}

describe('subagent_model_notice.notice', () => {
	it('names the subagent with the model that ran, not the alias requested', () => {
		const input = { subagent_type: 'design-consultant', model: 'opus' }

		expect(notice(payload(input, { resolvedModel: FABLE }))).toContain(
			'`design-consultant (Fable 5.2)`',
		)
	})

	it('covers any subagent on every mention, the close line included', () => {
		const text = notice(payload({ subagent_type: 'producer' }, { resolvedModel: FABLE }))

		expect(text).toContain('`producer (Fable 5.2)` on every mention, the close line included')
	})

	it('names the default type when the call names none', () => {
		expect(notice(payload({}, { resolvedModel: FABLE }))).toContain('`general-purpose (Fable 5.2)`')
	})

	it.each([
		['no model id', payload({ subagent_type: 'Explore' }, { status: 'completed' })],
		['a text response', payload({ subagent_type: 'Explore' }, 'done')],
		['a payload that is not JSON', 'not json'],
	])('says nothing on %s', (_case, raw_payload) => {
		expect(notice(raw_payload)).toBeUndefined()
	})
})
