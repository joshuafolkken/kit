import { describe, expect, it } from 'vitest'
import { own_words } from './own-words'

describe('own_words.of', () => {
	it('keeps the words the person wrote themselves', () => {
		expect(own_words.of('  リリースして  ')).toBe('リリースして')
	})

	it('drops quoted phrases and code spans', () => {
		expect(own_words.of('「リリースして」って何？ `pnpm josh release` "x"')).toBe('って何？')
	})

	it('reads an apostrophe between Latin letters as a contraction, not a quote', () => {
		const prompt = "Let's fix it, but don't file it"

		expect(own_words.of(prompt)).toBe(prompt)
	})

	it('drops a single-quoted phrase holding a contraction', () => {
		expect(own_words.of("say 'don't file' here")).toBe('say  here')
	})

	it('drops a single-quoted phrase beside kana', () => {
		expect(own_words.of("これは'リリースして'の例")).toBe('これはの例')
	})

	it('drops a fenced block and a quote line', () => {
		expect(own_words.of('```\npnpm josh release\n```\n> merge #1\nok')).toBe('ok')
	})
})

describe('own_words.of — a task notification in the prompt', () => {
	it('drops the notification block and keeps the person’s sentence after it', () => {
		const prompt = '<task-notification>\ntask b1 done\n</task-notification>\n5,6 推奨で'

		expect(own_words.of(prompt)).toBe('5,6 推奨で')
	})

	it('leaves nothing of a prompt that is only a notification', () => {
		expect(own_words.of('<task-notification>done</task-notification>')).toBe('')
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

describe('own_words.normalized', () => {
	it('reads full-width letters and stops as their plain forms, quotes still removed', () => {
		// cspell:disable-next-line
		expect(own_words.normalized('ｆｉｌｅ！ 「ｘ」')).toBe('file!')
	})
})
