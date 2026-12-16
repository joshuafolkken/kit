import { session_language } from '#scripts/josh/session-language'
import { run_board_seat_lines } from '#scripts/run/board/run-board-seat-lines'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { backlog_drive_idle_words } from './backlog-drive-idle-words'

const { ENGLISH_IDLE_WORDS, JAPANESE_IDLE_WORDS, session_words, words_for } =
	backlog_drive_idle_words

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('backlog_drive_idle_words.words_for', () => {
	it('picks the Japanese table for ja', () => {
		expect(words_for('ja')).toBe(JAPANESE_IDLE_WORDS)
	})

	it('picks the English table for any other language', () => {
		expect(words_for('en')).toBe(ENGLISH_IDLE_WORDS)
	})
})

describe('backlog_drive_idle_words.session_words', () => {
	it('follows JOSH_SESSION_LANG', () => {
		vi.stubEnv(session_language.ENV_KEY, 'en')
		expect(session_words()).toBe(ENGLISH_IDLE_WORDS)
		vi.stubEnv(session_language.ENV_KEY, 'ja')
		expect(session_words()).toBe(JAPANESE_IDLE_WORDS)
	})
})

describe('backlog_drive_idle_words tables', () => {
	it('reads the matching heading column', () => {
		expect([ENGLISH_IDLE_WORDS.column, JAPANESE_IDLE_WORDS.column]).toEqual(['en', 'ja'])
	})

	it('keeps the board phrase as the English shortfall lead', () => {
		expect(ENGLISH_IDLE_WORDS.no_candidate).toBe(run_board_seat_lines.NO_CANDIDATE)
	})

	it('fills the counts and the retry key into each sentence', () => {
		expect(ENGLISH_IDLE_WORDS.shortfall(2, 3)).toBe('2 lane(s) free, 3 running.')
		expect(JAPANESE_IDLE_WORDS.shortfall(2, 3)).toBe('空きレーン 2、実行中 3。')
		expect(JAPANESE_IDLE_WORDS.merged(4)).toBe('このランでマージした数: 4')
		expect(ENGLISH_IDLE_WORDS.requeue_failed('#7')).toBe('decided, but `run:add #7 --retry` failed')
	})
})
