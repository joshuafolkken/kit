import { describe, expect, it } from 'vitest'
import { pr_human_merge_spelling } from './pr-human-merge-spelling'

const AT = '2026-12-17T09:40:43.123Z'

describe('pr_human_merge_spelling.parse', () => {
	it('reads the number and the prompt time of the one spelling', () => {
		expect(pr_human_merge_spelling.parse(`42 --prompted-at ${AT}`)).toEqual({
			pr_number: 42,
			prompted_at: AT,
		})
	})

	it('reads a time without fractional seconds', () => {
		expect(pr_human_merge_spelling.parse('42 --prompted-at 2026-12-17T09:40:43Z')).toEqual({
			pr_number: 42,
			prompted_at: '2026-12-17T09:40:43Z',
		})
	})

	it.each([
		'42',
		`042 --prompted-at ${AT}`,
		`0 --prompted-at ${AT}`,
		'42 --prompted-at yesterday',
		'42 --prompted-at 2026-12-17T09:40:43+09:00',
		`--prompted-at ${AT} 42`,
		`42 --prompted-at ${AT} --yes`,
		`42  --prompted-at ${AT}`,
		`42 --sha ${'c'.repeat(40)}`,
	])('answers undefined for %j', (argument_text) => {
		expect(pr_human_merge_spelling.parse(argument_text)).toBeUndefined()
	})
})
