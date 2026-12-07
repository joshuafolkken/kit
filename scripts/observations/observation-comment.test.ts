import { session_language } from '#scripts/josh/session-language'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { observation_comment } from './observation-comment'

// joshuafolkken/kit#7665: only the note a person reads follows `JOSH_SESSION_LANG`; the heading and
// the fenced ledger line stay English.

const LINES = ['- k:followup-unrelated-test-rerun | d1 | 2026-12-08 | #9509']
const JAPANESE_NOTE_MARK = '観察台帳ではなくここに残す'
const ENGLISH_NOTE_MARK = 'Kept here rather than in the observation ledger'
const NOTE_INDEX = 2

afterEach(() => {
	vi.unstubAllEnvs()
})

// An empty value resolves as an unset one does (`session-language.ts`).
function body_in(lang: string): string {
	vi.stubEnv(session_language.ENV_KEY, lang)

	return observation_comment.body_of(LINES)
}

function without_note(body: string): Array<string> {
	return body.split('\n').filter((_line, index) => index !== NOTE_INDEX)
}

describe('observation_comment.body_of — the note follows the session language', () => {
	it.each(['', 'ja'])('writes the note in Japanese when the language is "%s"', (lang) => {
		const body = body_in(lang)

		expect(body).toContain(JAPANESE_NOTE_MARK)
		expect(body).not.toContain(ENGLISH_NOTE_MARK)
	})

	it('writes the note in English when the language is en', () => {
		const body = body_in('en')

		expect(body).toContain(ENGLISH_NOTE_MARK)
		expect(body).not.toContain(JAPANESE_NOTE_MARK)
	})

	it('keeps the heading and the fenced line the same in either language', () => {
		expect(without_note(body_in('ja'))).toStrictEqual(without_note(body_in('en')))
		expect(body_in('en').startsWith(observation_comment.HEADING)).toBe(true)
		expect(body_in('en')).toContain(['```', ...LINES, '```'].join('\n'))
	})
})
