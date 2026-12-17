import { describe, expect, it } from 'vitest'
import { pr_human_merge_spelling } from './pr-human-merge-spelling'

const HEAD = 'c'.repeat(40)

describe('pr_human_merge_spelling.parse', () => {
	it('reads the number and the head of the one spelling', () => {
		expect(pr_human_merge_spelling.parse(`42 --sha ${HEAD}`)).toEqual({
			pr_number: 42,
			head_sha: HEAD,
		})
	})

	it.each([
		'42',
		`042 --sha ${HEAD}`,
		`0 --sha ${HEAD}`,
		'42 --sha abc',
		`42 --sha ${HEAD.toUpperCase()}`,
		`--sha ${HEAD} 42`,
		`42 --sha ${HEAD} --yes`,
		`42  --sha ${HEAD}`,
	])('answers undefined for %j', (argument_text) => {
		expect(pr_human_merge_spelling.parse(argument_text)).toBeUndefined()
	})
})
