import { describe, expect, it } from 'vitest'
import { agent_consultation_model } from './agent-consultation-model'

// joshuafolkken/kit#5351: the consultation models.

const ANTHROPIC = 'anthropic'
const OPENAI = 'openai'
const FABLE = 'claude-fable-5-1'
const FABLE_NEXT = 'claude-fable-5-2'
const FABLE_FUTURE = 'claude-fable-9-9'
const OPUS = 'claude-opus-5-5'
const ASTRA = 'gpt-6.1-astra'
const SOL = 'gpt-6.1-sol'

describe('agent_consultation_model.consultation_provider — which provider a consultation model is', () => {
	it.each([
		[FABLE, ANTHROPIC],
		[FABLE_NEXT, ANTHROPIC],
		[FABLE_FUTURE, ANTHROPIC],
		['fable', ANTHROPIC],
		[ASTRA, OPENAI],
	])('reads %s as %s', (model, provider) => {
		expect(agent_consultation_model.consultation_provider(model)).toBe(provider)
	})

	it.each([OPUS, 'opus', 'sonnet', SOL, ''])('reads %s as none', (model) => {
		expect(agent_consultation_model.consultation_provider(model)).toBeUndefined()
	})
})

describe('agent_consultation_model.rated_provider — a main model above the investigation rate', () => {
	it.each([
		[OPUS, ANTHROPIC],
		['claude-opus-4-1', ANTHROPIC],
		['opus', ANTHROPIC],
		[FABLE, ANTHROPIC],
		[FABLE_NEXT, ANTHROPIC],
		[FABLE_FUTURE, ANTHROPIC],
		[ASTRA, OPENAI],
	])('places %s under %s', (model, provider) => {
		expect(agent_consultation_model.rated_provider(model)).toBe(provider)
	})

	it.each(['claude-sonnet-5-5', 'sonnet', 'claude-haiku-4-5', SOL, '<synthetic>', ''])(
		'places %s under no provider',
		(model) => {
			expect(agent_consultation_model.rated_provider(model)).toBeUndefined()
		},
	)
})
