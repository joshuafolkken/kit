import { describe, expect, it } from 'vitest'
import { subagent_model_notice } from './subagent-model-notice'

const { display_name, notice } = subagent_model_notice
const FABLE = 'claude-fable-5-2'

function payload(tool_input: unknown, tool_response: unknown): string {
	return JSON.stringify({ tool_name: 'Agent', tool_input, tool_response })
}

describe('subagent_model_notice.display_name', () => {
	it.each([
		[FABLE, 'Fable 5.2'],
		['claude-opus-5-6', 'Opus 5.6'],
		['claude-haiku-4-5-20251001', 'Haiku 4.5'],
		['claude-sonnet-6', 'Sonnet 6'],
	])('formats %s as %s', (model, expected) => {
		expect(display_name(model)).toBe(expected)
	})

	it.each(['gpt-6-codex', 'claude-opus-5-6[1m]', 'fable'])('shows %s as it is', (model) => {
		expect(display_name(model)).toBe(model)
	})
})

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
