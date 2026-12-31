import { translate_rules } from '#tools/oxlint/translate-rules'
import { describe, expect, it } from 'vitest'

const { translate, switch_all } = translate_rules

describe('translate_rules.translate', () => {
	it.each([
		['@typescript-eslint/no-explicit-any', 'typescript/no-explicit-any'],
		['@typescript-eslint/no-shadow', 'no-shadow'],
		['import-x/order', 'import/order'],
		['max-len', 'eslint-js/max-len'],
		['max-depth', 'max-depth'],
	])('names %s as %s and keeps its setting', (eslint_name, oxlint_name) => {
		const setting = ['error', { max: 2 }]

		expect(translate({ [eslint_name]: setting })).toStrictEqual({ [oxlint_name]: setting })
	})

	it('keeps a clone rule of sonarjs', () => {
		const rules = { 'sonarjs/no-identical-functions': 'error' }

		expect(translate(rules)).toStrictEqual(rules)
	})

	it('leaves out a rule that is switched off, not kept or not ported', () => {
		const rules = {
			'max-depth': 'off',
			'sonarjs/no-nested-conditional': 'error',
			'unicorn/no-for-loop': 'error',
		}

		expect(translate(rules)).toStrictEqual({})
	})
})

describe('translate_rules.switch_all', () => {
	it('gives every name the severity', () => {
		expect(switch_all(['no-var', 'max-depth'], 'off')).toStrictEqual({
			'no-var': 'off',
			'max-depth': 'off',
		})
	})
})
