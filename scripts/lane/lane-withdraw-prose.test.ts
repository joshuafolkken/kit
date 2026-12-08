import { session_language } from '#scripts/josh/session-language'
import { describe, expect, it, vi } from 'vitest'
import { lane_withdraw_prose, type Withdrawer } from './lane-withdraw-prose'

// joshuafolkken/kit#7668: the withdraw comment's sentences follow the session language, unset reading
// as Japanese; the `- Why:` label and the reason after it do not.

const REASON = 'superseded by #3780'
const ISSUE = '3769'
const WHY = `- Why: ${REASON}`
const RESUME = `\`pnpm josh run:add ${ISSUE} --retry\``
const EVERY_WITHDRAWER: ReadonlyArray<Withdrawer> = ['person', 'supervisor', 'merge', 'yield']

function lines_of(lang: string, by: Withdrawer, is_closed: boolean): Array<string> {
	vi.stubEnv(session_language.ENV_KEY, lang)

	return lane_withdraw_prose.comment(by, is_closed, REASON, ISSUE).split('\n')
}

function text_of(lang: string, by: Withdrawer, is_closed: boolean): string {
	return lines_of(lang, by, is_closed).join('\n')
}

describe('lane_withdraw_prose.comment — the session language', () => {
	it.each(['ja', ''])('writes an open issue’s comment in Japanese for %j', (lang) => {
		expect(lines_of(lang, 'person', false)).toStrictEqual([
			'人が `pnpm josh lane:withdraw` で今回のランから取り下げた。',
			'レーンの子を止めてレーンを閉じた。Issue は開いたまま: 今回のランでは再開せず、次のランで再び提示される。',
			`今のランで再開するなら ${RESUME}`,
			WHY,
		])
	})

	it('writes an open issue’s comment in English for en', () => {
		expect(lines_of('en', 'person', false)).toStrictEqual([
			'Withdrawn from the current run by a person with `pnpm josh lane:withdraw`.',
			'Its lane child was stopped and the lane closed. The Issue stays open: this run does not resume it, and the next run offers it again.',
			`To resume it in this run: ${RESUME}`,
			WHY,
		])
	})

	it('writes a closed issue’s comment in each language', () => {
		expect(lines_of('ja', 'merge', true)).toStrictEqual([
			'Issue がマージなしで閉じられた後に、`pnpm josh run:merge` がレーンを取り下げた。',
			'レーンの子を止めてレーンを閉じたので、レーンを持たず、再開もされない。',
			WHY,
		])
		expect(lines_of('en', 'merge', true)).toStrictEqual([
			'Its lane was withdrawn by `pnpm josh run:merge` after the Issue was closed without a merge.',
			'Its lane child was stopped and the lane closed, so it no longer holds a lane and is not resumed.',
			WHY,
		])
	})
})

// joshuafolkken/kit#9583: only an issue that leaves the run but stays open gets the in-run undo.
describe('lane_withdraw_prose.comment — the in-run undo', () => {
	it.each(['person', 'supervisor', 'merge'] as const)(
		'names `run:add --retry` on an open %s withdrawal in both languages',
		(by) => {
			expect(text_of('ja', by, false)).toContain(RESUME)
			expect(text_of('en', by, false)).toContain(RESUME)
		},
	)

	it.each(EVERY_WITHDRAWER)('leaves `run:add` off a closed %s withdrawal', (by) => {
		expect(text_of('ja', by, true)).not.toContain('run:add')
		expect(text_of('en', by, true)).not.toContain('run:add')
	})

	it('gives a yield its own tail and no `run:add`, as it stays in the run', () => {
		expect(lines_of('ja', 'yield', false)[1]).toContain('実装の編集より前にレーンを閉じた。')
		expect(lines_of('en', 'yield', false)[1]).toContain(
			'The lane closed before any implementation edit.',
		)
		expect(text_of('ja', 'yield', false)).not.toContain('run:add')
		expect(text_of('en', 'yield', false)).not.toContain('run:add')
	})
})

describe('lane_withdraw_prose.comment — what stays English', () => {
	it.each(EVERY_WITHDRAWER)(
		'ends the %s comment with the same `- Why:` line in both languages',
		(by) => {
			for (const is_closed of [true, false]) {
				expect(lines_of('ja', by, is_closed).at(-1)).toBe(WHY)
				expect(lines_of('en', by, is_closed).at(-1)).toBe(WHY)
			}
		},
	)
})
