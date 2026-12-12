import { describe, expect, it } from 'vitest'
import { concise_reply } from './concise-reply'
import { reply_close } from './reply-close'

const BODY = 'The gate passed and the pull request is open.'
const SECTION_CITATION = '"concise-reply"'
const SECTION_HEADING = '## concise-reply'
const NEXT_REVIEW = 'Next: wait for the review'
const NOTHING_LEFT_JA = 'このセッションのやり残しはない'
// The no-news one-liner while user decisions are pending: the next-step line with the rest listed.
const PENDING_DECISIONS = '次の一手: F1 を決める（推奨: A）\n- F2 の採否\n- F3 の採否'
// joshuafolkken/kit#9638 review: a table under a short next-step line is not the one-liner.
const NEXT_WITH_TABLE = '次の一手: レビュー待ち\n| a | b |\n| 1 | 2 |'
const NOTHING_LEFT_EN = 'Nothing left in this session.'
const JA_NEXT_FORM = '`次の一手: <次にすべきこと>`'
const EN_NEXT_FORM = '`Next: <what to do next>`'

function reply(...lines: ReadonlyArray<string>): string {
	return [BODY, '', ...lines].join('\n')
}

// joshuafolkken/kit#8299: a reply ends with what comes next or that nothing is left.
describe('reply_close.is_open', () => {
	it.each([
		'次の一手: レビューを待つ',
		'Next: halfrun #8299',
		NOTHING_LEFT_JA,
		NOTHING_LEFT_EN,
		'- **次の一手:** マージを待つ',
		'**Next**: wait for the review',
	])('passes a last paragraph closed with %s', (close) => {
		expect(reply_close.is_open(reply(close), '')).toBe(false)
	})

	it('passes a close followed by bare URL lines', () => {
		const message = reply(NEXT_REVIEW, '', 'https://github.com/o/r/pull/1')

		expect(reply_close.is_open(message, '')).toBe(false)
	})

	it('sends back a reply with no close line', () => {
		expect(reply_close.is_open(BODY, '')).toBe(true)
	})

	it('sends back a reply whose close sits only in an earlier paragraph', () => {
		const message = [NEXT_REVIEW, '', BODY].join('\n')

		expect(reply_close.is_open(message, '')).toBe(true)
	})

	it('sends back a reply even when the prompt asked for the detail', () => {
		expect(reply_close.is_open(BODY, '詳しく教えて')).toBe(true)
	})

	it('stays quiet on a reply that is only a code block', () => {
		expect(reply_close.is_open(['```', BODY, '```'].join('\n'), '')).toBe(false)
	})

	it('stays quiet on a reply carrying a Recommended: decision', () => {
		expect(reply_close.is_open(reply('Recommended: merge it'), '')).toBe(false)
	})

	it('stays quiet when the prompt could not be read', () => {
		expect(reply_close.is_open(BODY, undefined)).toBe(false)
	})
})

// joshuafolkken/kit#9006: every decision pending on the user rides the close — the recommended one
// on the line, the rest as a list in the same paragraph.
describe('reply_close next-step close listing every pending decision', () => {
	const NEXT_APPROVE = '次の一手: マージを承認する'
	const PENDING = ['- 調査する #9100', '- wake ログの注記を確認する（起票の下書き）']
	const LONG_ITEM = `- ${'判断'.repeat(60)}`
	const LONG_ITEMS = [LONG_ITEM, LONG_ITEM, LONG_ITEM, LONG_ITEM]

	it('passes a next-step line followed by a list of the remaining decisions', () => {
		expect(reply_close.is_open(reply(NEXT_APPROVE, ...PENDING), '')).toBe(false)
	})

	it('passes a next-step line naming a single decision as before', () => {
		expect(reply_close.is_open(reply(NEXT_APPROVE), '')).toBe(false)
	})

	it('passes a listed close whose list alone is over the prose limit', () => {
		const message = reply(NEXT_APPROVE, ...LONG_ITEMS)

		expect(reply_close.is_open(message, '')).toBe(false)
		expect(concise_reply.is_over(message, '')).toBe(false)
	})
})

describe('reply_close.build_reason', () => {
	it('opens with the row reason and carries the section', () => {
		const reason = reply_close.build_reason('en')

		expect(reason.startsWith(reply_close.REASON_OPENING)).toBe(true)
		expect(reason).toContain(SECTION_CITATION)
		expect(reason).toContain(SECTION_HEADING)
	})

	it('names the close form of the session language', () => {
		expect(reply_close.build_reason('ja')).toContain(JA_NEXT_FORM)
		expect(reply_close.build_reason('en')).toContain(EN_NEXT_FORM)
	})

	// joshuafolkken/kit#9006: the section the refusal carries tells the rewrite to list every decision
	// pending on the user, whatever the reply's topic.
	it('carries the rule that the close lists every decision pending on the user', () => {
		const reason = reply_close.build_reason('ja')

		expect(reason).toContain('ユーザーの判断を待っている件がある')
		expect(reason).toContain('返信の話題に関係なく全部を「次の一手:」に載せ')
	})

	it('omits the section when the principles file cannot be read', () => {
		expect(reply_close.build_reason('en', '/nonexistent')).not.toContain(SECTION_HEADING)
	})

	it('asks for the close paragraph alone, not the reply again', () => {
		expect(reply_close.build_reason('en')).toContain('Reply with only the close paragraph')
	})
})

// A table or list after the close line hides it: the refusal names that case.
describe('reply_close.reason_of — a close followed by a table or list', () => {
	const TABLE = ['| # | item |', '| - | ---- |', '| 1 | gate |']

	it.each([
		['a table', TABLE],
		['a list', ['- gate', '- review']],
	])('names %s that follows the close line', (_name, block) => {
		const reason = reply_close.reason_of(reply(NEXT_REVIEW, '', ...block), '', 'en', false)

		expect(reason).toContain(reply_close.BURIED_NOTE)
	})

	it('leaves the note out when no close line is in the reply', () => {
		const reason = reply_close.reason_of(reply('', ...TABLE), '', 'en', false)

		expect(reason).toBeDefined()
		expect(reason).not.toContain(reply_close.BURIED_NOTE)
	})

	it('leaves the note out when prose follows the close line', () => {
		expect(reply_close.reason_of(reply(NEXT_REVIEW, '', BODY), '', 'en', false)).not.toContain(
			reply_close.BURIED_NOTE,
		)
	})
})

// A one-line no-news reply to an automated notice follows a reply that already closed.
describe('reply_close.is_quiet_notice', () => {
	const QUIET = '新しい報告はありません。前回の報告のとおりです。'
	const AT_LIMIT = 'a'.repeat(reply_close.QUIET_NOTICE_LIMIT)

	it.each([QUIET, AT_LIMIT, `  ${QUIET}\n`])('exempts %s on a notice turn', (message) => {
		expect(reply_close.is_quiet_notice(message, true, true)).toBe(true)
	})

	it('never exempts a reply on a turn the person opened', () => {
		expect(reply_close.is_quiet_notice(QUIET, false, false)).toBe(false)
	})

	it.each([
		['over the limit', `${AT_LIMIT}a`],
		['on two lines', `${QUIET}\n${QUIET}`],
		['a line and a table', `${QUIET}\n| a | b |`],
		['a next-step line with its list in another paragraph', '次の一手: F1 を決める\n\n- F2\n- F3'],
		['a list under a line that is not the next step', `${QUIET}\n- F2\n- F3`],
		['a next-step line over the limit', `次の一手: ${AT_LIMIT}\n- F2`],
		['a table under a short next-step line', NEXT_WITH_TABLE],
		['a code block under a short next-step line', '次の一手: レビュー待ち\n```\nlog\n```'],
		['a long list item under a short next-step line', `次の一手: レビュー待ち\n- ${AT_LIMIT}a`],
		['prose under a short next-step line', `次の一手: レビュー待ち\n${QUIET}`],
	])('does not exempt a reply %s', (_name, message) => {
		expect(reply_close.is_quiet_notice(message, true, false)).toBe(false)
	})

	it('exempts a next-step line listing the pending user decisions', () => {
		expect(reply_close.is_quiet_notice(PENDING_DECISIONS, true, true)).toBe(true)
	})
})

describe('reply_close.is_quiet_notice — a nothing-left claim', () => {
	it.each([
		NOTHING_LEFT_JA,
		`調査完了。${NOTHING_LEFT_JA}`,
		`Checked. ${NOTHING_LEFT_EN}`,
		'やり残しはない。',
		'やり残しは無い。',
		'やり残しはありません。',
		'やり残しなし。',
		'やり残しがありません。',
		'Nothing is left in this session.',
	])('exempts %s only while no work is pending', (message) => {
		expect(reply_close.is_quiet_notice(message, true, false)).toBe(true)
		expect(reply_close.is_quiet_notice(message, true, true)).toBe(false)
	})

	it('states the pending-work condition in the exemption the prompt-time lines quote', () => {
		expect(reply_close.QUIET_NOTICE_EXEMPTION).toContain(
			'never says nothing is left while a task still runs',
		)
	})
})

describe('reply_close.note_of', () => {
	it('adds the close instruction only for an open reply', () => {
		expect(reply_close.note_of(BODY, '', 'en', false)).toBe(reply_close.close_note('en'))
		expect(reply_close.note_of(reply(NEXT_REVIEW), '', 'en', false)).toBe('')
	})

	it('offers only the next-step line to an open reply while work is pending', () => {
		const note = reply_close.note_of(BODY, '', 'ja', true)

		expect(note).toBe(' End its last paragraph with `次の一手: <次にすべきこと>`.')
		expect(note).not.toContain('やり残し')
	})

	it('adds the pending instruction for a nothing-left close while work is pending', () => {
		expect(reply_close.note_of(reply(NOTHING_LEFT_EN), '', 'en', true)).toBe(
			reply_close.pending_note('en'),
		)
	})
})

describe('reply_close.reason_of', () => {
	it('returns the reason only for an open reply', () => {
		expect(reply_close.reason_of(BODY, '', 'en', false)).toBe(reply_close.build_reason('en'))
		expect(reply_close.reason_of(reply(NEXT_REVIEW), '', 'en', false)).toBeUndefined()
	})
})

// joshuafolkken/kit#9004: the nothing-left close is false while a background task still runs.
describe('reply_close nothing-left close while work is pending', () => {
	it.each([NOTHING_LEFT_JA, NOTHING_LEFT_EN])('refuses %s while work is pending', (close) => {
		const reason = reply_close.reason_of(reply(close), '', 'ja', true)

		expect(reason).toBe(reply_close.build_pending_reason('ja'))
		expect(reason?.startsWith(reply_close.PENDING_OPENING)).toBe(true)
	})

	it('names what to do next in the session language', () => {
		const reason = reply_close.build_pending_reason('ja')

		expect(reason).toContain('Wait for the task')
		expect(reason).toContain('stop it')
		expect(reason).toContain(JA_NEXT_FORM)
		expect(reply_close.build_pending_reason('en')).toContain(EN_NEXT_FORM)
	})

	it('passes a nothing-left close when no work is pending', () => {
		expect(reply_close.reason_of(reply(NOTHING_LEFT_JA), '', 'ja', false)).toBeUndefined()
		expect(reply_close.reason_of(reply(NOTHING_LEFT_EN), '', 'en', false)).toBeUndefined()
	})

	it.each(['次の一手: 完了通知を待つ', NEXT_REVIEW])(
		'passes a %s close while work is pending',
		(close) => {
			expect(reply_close.reason_of(reply(close), '', 'ja', true)).toBeUndefined()
		},
	)

	it('passes a nothing-left line beside a next-step line while work is pending', () => {
		const message = reply(NOTHING_LEFT_JA, NEXT_REVIEW)

		expect(reply_close.reason_of(message, '', 'ja', true)).toBeUndefined()
	})

	it('stays quiet on a pending nothing-left close when the prompt could not be read', () => {
		expect(reply_close.is_premature(reply(NOTHING_LEFT_EN), undefined, true)).toBe(false)
	})
})

// joshuafolkken/kit#9638: while a delegated report is out, the reply holds only settled answers.
describe('reply_close.waiting_reason', () => {
	const WAIT_LINE = '調査 2 件の戻りを待っている'

	it('sends back a multi-line reply while a delegated report is out', () => {
		const reason = reply_close.waiting_reason(reply(NEXT_REVIEW), '', true, 'ja')

		expect(reason).toContain(reply_close.WAITING_OPENING)
		expect(reason).toContain(SECTION_CITATION)
	})

	it('asks for a one-line rewrite that repeats nothing but the next step', () => {
		const reason = reply_close.waiting_reason(reply(NEXT_REVIEW), '', true, 'ja')

		expect(reason).toContain('repeating nothing already shown but `次の一手:`')
	})

	it('sends back one line longer than the quiet-notice limit', () => {
		const long = 'a'.repeat(reply_close.QUIET_NOTICE_LIMIT + 1)

		expect(reply_close.waiting_reason(long, '', true, 'ja')).toContain(reply_close.WAITING_OPENING)
	})

	it('passes a one-line wait reply', () => {
		expect(reply_close.waiting_reason(WAIT_LINE, '', true, 'ja')).toBeUndefined()
	})

	it('passes a next-step line listing the pending user decisions', () => {
		expect(reply_close.waiting_reason(PENDING_DECISIONS, '', true, 'ja')).toBeUndefined()
	})

	it('points the rewrite to the next-step line when user decisions are pending', () => {
		const reason = reply_close.waiting_reason(reply(NEXT_REVIEW), '', true, 'ja')

		expect(reason).toContain('with user decisions pending, that line is `次の一手:`')
	})

	it('passes a multi-line reply once every report is back', () => {
		expect(reply_close.waiting_reason(reply(NEXT_REVIEW), '', false, 'ja')).toBeUndefined()
	})

	it('stays quiet on a waiting reply when the prompt could not be read', () => {
		expect(reply_close.waiting_reason(reply(NEXT_REVIEW), undefined, true, 'ja')).toBeUndefined()
	})
})

// joshuafolkken/kit#9638 interaction review: the refusal names the allowed path for settled answers too.
describe('reply_close.waiting_reason — a reply of settled answers', () => {
	it('names the resend, changed only as the appended notes ask, before the one-line rewrite', () => {
		const reason = reply_close.waiting_reason(reply(NEXT_REVIEW), '', true, 'ja')

		expect(reason).toContain(
			'holds only answers no pending report can change. Nothing else here → resend, changed only as later notes ask; else rewrite as one line',
		)
		expect(reason).not.toContain('unchanged')
	})
})

// The wait remedy names the next-step label the appended close note names, in the session language.
describe('reply_close.waiting_reason — the session language', () => {
	it('names the next-step label of an English session', () => {
		const reason = reply_close.waiting_reason(reply(NEXT_REVIEW), '', true, 'en')

		expect(reason).toContain('repeating nothing already shown but `Next:`')
		expect(reason).not.toContain('次の一手')
	})
})

// joshuafolkken/kit#9638 review: the wait one-liner bounds the whole reply, not only its prose.
describe('reply_close.waiting_reason — content under the next-step line', () => {
	it('sends back a table under a short next-step line', () => {
		expect(reply_close.waiting_reason(NEXT_WITH_TABLE, '', true, 'ja')).toContain(
			reply_close.WAITING_OPENING,
		)
	})
})
