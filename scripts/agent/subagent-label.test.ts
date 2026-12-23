import { describe, expect, it } from 'vitest'
import { agent_model_alias } from './agent-model-alias'
import { subagent_label } from './subagent-label'

const { display_name, label_of, without_models } = subagent_label
const NAME = 'producer'
const CODE_NAME = '`producer`'

describe('subagent_label.display_name', () => {
	it.each([
		['claude-fable-5-2', 'Fable 5.2'],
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

describe('subagent_label.without_models', () => {
	it.each(agent_model_alias.FAMILIES)(
		'takes the model out of a label of the family %s',
		(family) => {
			expect(without_models(label_of(NAME, `claude-${family}-5-6`))).toBe(NAME)
			expect(without_models(label_of(CODE_NAME, `claude-${family}-6`))).toBe(CODE_NAME)
		},
	)

	it.each([
		'producer (round 2)',
		'producer (opus 5.6)',
		'producer (Opus)',
		'producer (Opus 5.6 の報告)',
		'(Opus 5.6)',
	])('leaves %s as it is', (text) => {
		expect(without_models(text)).toBe(text)
	})
})
