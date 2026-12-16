import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { concise_reply } from './concise-reply'

const make_directory = temporary_directory()

const OVER = 'あ'.repeat(concise_reply.PROSE_LIMIT + 1)
const AT_LIMIT = 'あ'.repeat(concise_reply.PROSE_LIMIT)
const SECTION_CITATION = '"concise-reply"'
const SECTION_HEADING = '## concise-reply'
const KEEP_DECISION = 'Attach only its `Recommended:` / `Alternative:` lines'

describe('concise_reply.is_over', () => {
	it('is true for narrative over the limit', () => {
		expect(concise_reply.is_over(OVER, '')).toBe(true)
	})

	it('is false for narrative at the limit', () => {
		expect(concise_reply.is_over(AT_LIMIT, '')).toBe(false)
	})

	it('counts no code block, table or list', () => {
		const structured = [
			'結論です。',
			'```',
			OVER,
			'```',
			`| ${OVER} |`,
			`- ${OVER}`,
			`1. ${OVER}`,
		].join('\n')

		expect(concise_reply.is_over(structured, '')).toBe(false)
	})

	it('is false for a fixed output returned in a code block alone', () => {
		expect(concise_reply.is_over(['```', OVER, '```'].join('\n'), '')).toBe(false)
	})

	it.each(concise_reply.EXEMPT_WORDS)('exempts a prompt that asks %s', (word) => {
		expect(concise_reply.is_over(OVER, `もっと${word}説明して`)).toBe(false)
	})

	it('refuses nothing when the prompt could not be read', () => {
		expect(concise_reply.is_over(OVER, undefined)).toBe(false)
	})

	it('counts no list written with ・ or •', () => {
		expect(concise_reply.is_over([`・${OVER}`, `• ${OVER}`].join('\n'), '')).toBe(false)
	})

	it('counts letters and digits, not punctuation or whitespace', () => {
		expect(concise_reply.prose_length('a b, 1。 **c**')).toBe(4)
	})
})

// The Stop hook runs after the reply is shown, so the refusal never asks for a second copy.
describe('concise_reply.build_reason — no resend', () => {
	it('asks for no resend of the shown reply or its tables, one line now and shorter prose later', () => {
		const reason = concise_reply.build_reason(OVER)

		expect(reason).toContain('already on screen: do not resend it, its tables or its lists')
		expect(reason).toContain('Reply with one line')
		expect(reason).toContain('keep the prose of your later replies within the limit')
		expect(reason).not.toMatch(/shortened reply|cut the prose/u)
	})
})

describe('concise_reply.build_reason', () => {
	it('opens with the constant rule-value credits, and names the count and the section', () => {
		const reason = concise_reply.build_reason(OVER)

		expect(reason.startsWith(concise_reply.REASON_OPENING)).toBe(true)
		expect(reason).toContain(`${String(concise_reply.PROSE_LIMIT + 1)} of`)
		expect(reason).toContain(SECTION_CITATION)
	})

	it('asks a reply carrying a decision to attach only its decision lines', () => {
		const decided = `${OVER}\nRecommended: ship it`

		expect(concise_reply.build_reason(decided)).toContain(KEEP_DECISION)
		expect(concise_reply.build_reason(OVER)).not.toContain(KEEP_DECISION)
	})

	it('carries the section body from principles.md', () => {
		expect(concise_reply.build_reason(OVER)).toContain(SECTION_HEADING)
	})

	// joshuafolkken/kit#9179: the rewrite asks for numbered lists, so a person answers by number.
	it.each([
		'1 件ごとに番号を振る',
		'同じ一覧を再び示すときは番号を変えず',
		'消えた件の番号は詰めない',
		'ユーザーは番号で答えられる',
	])('carries the list-numbering rule into the rewrite: %s', (rule) => {
		expect(concise_reply.build_reason(OVER)).toContain(rule)
	})

	it('still names the section when principles.md cannot be read', () => {
		const reason = concise_reply.build_reason(OVER, make_directory('concise-reply-'))

		expect(reason).toContain(SECTION_CITATION)
		expect(reason).not.toContain(SECTION_HEADING)
	})
})

describe('concise_reply.build_reason command placement', () => {
	it('carries the rule that a command never sits in a table cell or a list item', () => {
		expect(concise_reply.build_reason(OVER)).toContain(
			'表のセル・箇条書きの項目にコマンドを埋め込まず',
		)
	})
})
