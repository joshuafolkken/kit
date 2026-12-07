import { session_language } from '#scripts/josh/session-language'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { backlog_drive_decision_words } from './backlog-drive-decision-words'

const PATHS = ['scripts/a.test.ts', 'docs/b.md']

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('backlog_drive_decision_words.words', () => {
	it('names every path of a behavior-neutral change in English (joshuafolkken/kit#9485)', () => {
		vi.stubEnv(session_language.ENV_KEY, 'en')

		const text = backlog_drive_decision_words.words().neutral(PATHS)

		expect(text).toContain('scripts/a.test.ts, docs/b.md')
		expect(text).toContain('no behavior changes')
	})

	it('follows a Japanese session language', () => {
		vi.stubEnv(session_language.ENV_KEY, 'ja')

		const text = backlog_drive_decision_words.words().neutral(PATHS)

		expect(text).toContain('scripts/a.test.ts、docs/b.md')
		expect(text).toContain('動作は変わらない')
	})
})
