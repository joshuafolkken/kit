import { describe, expect, it } from 'vitest'
import { own_words } from './own-words'

describe('own_words.of', () => {
	it('keeps the words the person wrote themselves', () => {
		expect(own_words.of('  リリースして  ')).toBe('リリースして')
	})

	it('drops quoted phrases and code spans', () => {
		expect(own_words.of('「リリースして」って何？ `pnpm josh release` "x"')).toBe('って何？')
	})

	it('drops a fenced block and a quote line', () => {
		expect(own_words.of('```\npnpm josh release\n```\n> merge #1\nok')).toBe('ok')
	})
})

describe('own_words.whole_lines', () => {
	it('keeps each line written wholly in the person’s own words, trimmed', () => {
		expect(own_words.whole_lines('  読んだ  \nrelease')).toEqual(['読んだ', 'release'])
	})

	it('leaves out a whole line a quote or a code span sits in', () => {
		const prompt = "please 'do not' release\nリリースして「はいけない」\nrun `x` now\nok"

		expect(own_words.whole_lines(prompt)).toEqual(['ok'])
	})

	it('leaves out fenced and quoted lines', () => {
		expect(own_words.whole_lines('```\nrelease\n```\n> release')).toEqual([])
	})
})
