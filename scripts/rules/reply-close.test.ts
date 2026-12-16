import { describe, expect, it } from 'vitest'
import { concise_reply } from './concise-reply'
import { reply_close } from './reply-close'

const BODY = 'The gate passed and the pull request is open.'
const SECTION_CITATION = '"concise-reply"'
const SECTION_HEADING = '## concise-reply'
const NEXT_REVIEW = 'Next: wait for the review'
const NOTHING_LEFT_JA = 'このセッションのやり残しはない'
const AGENT_JA = 'エージェント指示: 記載漏れはない'
// The no-news reply while user decisions are pending: the two close lines with the rest listed.
const PENDING_DECISIONS = `${AGENT_JA}\n次の一手: F1 を決める（推奨: A）\n- F2 の採否\n- F3 の採否`
// joshuafolkken/kit#9638 review: a table under the short close lines is not the no-news reply.
const NEXT_WITH_TABLE = `${AGENT_JA}\n次の一手: レビュー待ち\n| a | b |\n| 1 | 2 |`
const NOTHING_LEFT_EN = 'Nothing left in this session.'
const JA_NEXT_FORM = '`次の一手: <次にすべきこと>`'
const EN_NEXT_FORM = '`Next: <what to do next>`'
const JA_AGENT_FORM = '`エージェント指示: <指示の記載漏れ>`'
const EN_AGENT_FORM = '`Agent instructions: <instruction gaps>`'
const AGENT_EN = 'Agent instructions: none'
const NEXT_NONE_JA = '次の一手: なし'
const NEXT_NONE_EN = 'Next: none'
const { SETTLED } = reply_close
const PENDING = { ...SETTLED, is_pending: true }
// A subagent delegated since the person's last prompt is out: the agent line is optional.
const DELEGATED = { is_pending: true, requires_agent: false, is_notice_turn: false }

function reply(...lines: ReadonlyArray<string>): string {
	return [BODY, '', ...lines].join('\n')
}

// joshuafolkken/kit#8299: a reply ends with what comes next and the agent-instruction gaps.
describe('reply_close.is_open', () => {
	it.each([
		'次の一手: レビューを待つ',
		'Next: halfrun #8299',
		NEXT_NONE_JA,
		NEXT_NONE_EN,
		'- **次の一手:** マージを待つ',
		'**次の一手**: マージを待つ',
		'**Next**: wait for the review',
	])('passes a last paragraph closed with %s', (close) => {
		expect(reply_close.is_open(reply(close, AGENT_JA), '')).toBe(false)
	})

	it.each([AGENT_JA, AGENT_EN, '**エージェント指示:** なし', '**Agent instructions**: none'])(
		'passes the agent-instructions line %s',
		(agent) => {
			expect(reply_close.is_open(reply(NEXT_REVIEW, agent), '')).toBe(false)
		},
	)

	it('passes a close followed by bare URL lines', () => {
		const message = reply(NEXT_REVIEW, AGENT_EN, '', 'https://github.com/o/r/pull/1')

		expect(reply_close.is_open(message, '')).toBe(false)
	})
})

// A close lacking either line is open: the next step is always there, "none" when nothing is left.
describe('reply_close.is_open — a close lacking a line', () => {
	it('sends back a reply with no close line', () => {
		expect(reply_close.is_open(BODY, '')).toBe(true)
	})

	it.each([
		['the next-step line alone', [NEXT_REVIEW]],
		['the agent-instructions line alone', [AGENT_JA]],
		['the label-free nothing-left line', [NOTHING_LEFT_JA, AGENT_JA]],
		['the English label-free nothing-left line', [NOTHING_LEFT_EN, AGENT_EN]],
	])('sends back a close with %s', (_name, lines) => {
		expect(reply_close.is_open(reply(...lines), '')).toBe(true)
	})

	it('sends back a close whose two lines sit in different paragraphs', () => {
		expect(reply_close.is_open(reply(NEXT_REVIEW, '', AGENT_EN), '')).toBe(true)
	})

	it('sends back a reply whose close sits only in an earlier paragraph', () => {
		const message = [NEXT_REVIEW, AGENT_EN, '', BODY].join('\n')

		expect(reply_close.is_open(message, '')).toBe(true)
	})
})

describe('reply_close.is_open — quiet cases', () => {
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
	const PENDING_ITEMS = ['- 調査する #9100', '- wake ログの注記を確認する（起票の下書き）']
	const LONG_ITEM = `- ${'判断'.repeat(60)}`
	const LONG_ITEMS = [LONG_ITEM, LONG_ITEM, LONG_ITEM, LONG_ITEM]

	it('passes a next-step line followed by a list of the remaining decisions', () => {
		expect(reply_close.is_open(reply(NEXT_APPROVE, ...PENDING_ITEMS, AGENT_JA), '')).toBe(false)
	})

	it('passes a next-step line naming a single decision as before', () => {
		expect(reply_close.is_open(reply(NEXT_APPROVE, AGENT_JA), '')).toBe(false)
	})

	it('passes a listed close whose list alone is over the prose limit', () => {
		const message = reply(NEXT_APPROVE, ...LONG_ITEMS, AGENT_JA)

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

	it('names both close lines of the session language', () => {
		expect(reply_close.build_reason('ja')).toContain(JA_NEXT_FORM)
		expect(reply_close.build_reason('ja')).toContain(JA_AGENT_FORM)
		expect(reply_close.build_reason('en')).toContain(EN_NEXT_FORM)
		expect(reply_close.build_reason('en')).toContain(EN_AGENT_FORM)
	})

	it('offers the none value of the next-step line', () => {
		expect(reply_close.build_reason('ja')).toContain(`\`${NEXT_NONE_JA}\``)
		expect(reply_close.build_reason('en')).toContain(`\`${NEXT_NONE_EN}\``)
	})

	// joshuafolkken/kit#9006: the section the refusal carries tells the rewrite to list every decision
	// pending on the user, whatever the reply's topic.
	it('carries the rule that the close lists every decision pending on the user', () => {
		const reason = reply_close.build_reason('ja')

		expect(reason).toContain('ユーザーの判断を待っている件がある')
		expect(reason).toContain('返信の話題に関係なく全部を「次の一手:」に載せ')
	})

	it('omits the section when the principles file cannot be read', () => {
		expect(reply_close.build_reason('en', SETTLED, '/nonexistent')).not.toContain(SECTION_HEADING)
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
		const reason = reply_close.reason_of(
			reply(NEXT_REVIEW, AGENT_EN, '', ...block),
			'',
			'en',
			SETTLED,
		)

		expect(reason).toContain(reply_close.BURIED_NOTE)
	})

	it('leaves the note out when no close line is in the reply', () => {
		const reason = reply_close.reason_of(reply('', ...TABLE), '', 'en', SETTLED)

		expect(reason).toBeDefined()
		expect(reason).not.toContain(reply_close.BURIED_NOTE)
	})

	it('leaves the note out when prose follows the close line', () => {
		expect(reply_close.reason_of(reply(NEXT_REVIEW, '', BODY), '', 'en', SETTLED)).not.toContain(
			reply_close.BURIED_NOTE,
		)
	})
})

// A no-news reply to an automated notice is its two close lines alone.
describe('reply_close.is_quiet_notice', () => {
	const QUIET = '新しい報告はありません。前回の報告のとおりです。'
	const WAIT_NEXT = '次の一手: 調査の戻りを待つ'
	const QUIET_CLOSE = `${AGENT_JA}\n${WAIT_NEXT}`
	// The next-step label counts four letters, so this line holds exactly the limit.
	const AT_LIMIT = `次の一手: ${'a'.repeat(reply_close.QUIET_NOTICE_LIMIT - 4)}`

	it.each([
		QUIET_CLOSE,
		`${AGENT_JA}\n${AT_LIMIT}`,
		`  ${QUIET_CLOSE}\n`,
		`${WAIT_NEXT}\n${AGENT_JA}`,
	])('exempts %s on a notice turn', (message) => {
		expect(reply_close.is_quiet_notice(message, true, PENDING)).toBe(true)
	})

	it('never exempts a reply on a turn the person opened', () => {
		expect(reply_close.is_quiet_notice(QUIET_CLOSE, false, SETTLED)).toBe(false)
	})

	it.each([
		['of one plain line', QUIET],
		['of the next-step line alone', WAIT_NEXT],
		['of the agent line alone', AGENT_JA],
		['over the limit', `${AGENT_JA}\n${AT_LIMIT}a`],
		['with a plain line', `${QUIET_CLOSE}\n${QUIET}`],
		['with a table', `${QUIET_CLOSE}\n| a | b |`],
		['with its list in another paragraph', `${QUIET_CLOSE}\n\n- F2\n- F3`],
		['with a table under the close lines', NEXT_WITH_TABLE],
		['with a code block under the close lines', `${QUIET_CLOSE}\n\`\`\`\nlog\n\`\`\``],
		['with a long list item', `${QUIET_CLOSE}\n- ${'a'.repeat(reply_close.QUIET_NOTICE_LIMIT)}a`],
	])('does not exempt a reply %s', (_name, message) => {
		expect(reply_close.is_quiet_notice(message, true, SETTLED)).toBe(false)
	})

	it('exempts the close lines listing the pending user decisions', () => {
		expect(reply_close.is_quiet_notice(PENDING_DECISIONS, true, PENDING)).toBe(true)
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
	])('exempts %s only while no work is pending', (claim) => {
		const message = `${AGENT_JA}\n次の一手: ${claim}`

		expect(reply_close.is_quiet_notice(message, true, SETTLED)).toBe(true)
		expect(reply_close.is_quiet_notice(message, true, PENDING)).toBe(false)
	})
})

// joshuafolkken/kit#9004: the next-step line's none value is the claim too; the agent line's is not.
describe('reply_close.is_quiet_notice — a none next-step value', () => {
	const AGENT_NONE_JA = 'エージェント指示: なし'
	const NEXT_WAIT_JA = '次の一手: F2 の報告待ち'

	it.each([
		[`${AGENT_EN}\n${NEXT_NONE_EN}`],
		[`${AGENT_NONE_JA}\n${NEXT_NONE_JA}`],
		[`${AGENT_NONE_JA}\n次の一手: 無し`],
	])('exempts the none close %j only while no work is pending', (message) => {
		expect(reply_close.is_quiet_notice(message, true, SETTLED)).toBe(true)
		expect(reply_close.is_quiet_notice(message, true, PENDING)).toBe(false)
	})

	it.each([
		[`${AGENT_NONE_JA}\n${NEXT_WAIT_JA}`],
		[`${AGENT_JA}\n${NEXT_WAIT_JA}`],
		[`${AGENT_EN}\nNext: wait for the F2 report`],
	])('exempts %j while work is pending: only the next-step value counts', (message) => {
		expect(reply_close.is_quiet_notice(message, true, PENDING)).toBe(true)
	})
})

describe('reply_close.note_of', () => {
	it('adds the close instruction only for an open reply', () => {
		expect(reply_close.note_of(BODY, '', 'en', SETTLED)).toBe(reply_close.close_note('en'))
		expect(reply_close.note_of(reply(NEXT_REVIEW, AGENT_EN), '', 'en', SETTLED)).toBe('')
	})

	it('drops the none value from the close offered while work is pending', () => {
		const note = reply_close.note_of(BODY, '', 'ja', PENDING)

		expect(note).toBe(` End its last paragraph with ${JA_AGENT_FORM}、${JA_NEXT_FORM}.`)
		expect(note).not.toContain(NEXT_NONE_JA)
	})

	it('adds the pending instruction for a none next step while work is pending', () => {
		expect(reply_close.note_of(reply(NEXT_NONE_EN, AGENT_EN), '', 'en', PENDING)).toBe(
			reply_close.pending_note('en'),
		)
	})
})

describe('reply_close.reason_of', () => {
	it('returns the reason only for an open reply', () => {
		expect(reply_close.reason_of(BODY, '', 'en', SETTLED)).toBe(reply_close.build_reason('en'))
		expect(reply_close.reason_of(reply(NEXT_REVIEW, AGENT_EN), '', 'en', SETTLED)).toBeUndefined()
	})
})

// joshuafolkken/kit#9004: a next step of none is false while a background task still runs.
describe('reply_close nothing-left next step while work is pending', () => {
	const NONE_CLOSES = [
		NEXT_NONE_JA,
		NEXT_NONE_EN,
		`${NEXT_NONE_JA} — ${NOTHING_LEFT_JA}`,
		'**次の一手**: なし',
		'次の一手:** なし**',
		`Next: ${NOTHING_LEFT_EN}`,
	]

	it.each(NONE_CLOSES)('refuses %s while work is pending', (close) => {
		const reason = reply_close.reason_of(reply(close, AGENT_JA), '', 'ja', PENDING)

		expect(reason).toBe(reply_close.build_pending_reason('ja'))
		expect(reason?.startsWith(reply_close.PENDING_OPENING)).toBe(true)
	})

	it.each(NONE_CLOSES)('passes %s when no work is pending', (close) => {
		expect(reply_close.reason_of(reply(close, AGENT_JA), '', 'ja', SETTLED)).toBeUndefined()
	})

	it('reads a word starting with the none value as a next step', () => {
		const message = reply('次の一手: なしで進めるかを決める', AGENT_JA)

		expect(reply_close.reason_of(message, '', 'ja', PENDING)).toBeUndefined()
	})
})

describe('reply_close pending reason and next steps naming the task', () => {
	it('names what to do next in the session language', () => {
		const reason = reply_close.build_pending_reason('ja')

		expect(reason).toContain('Wait for the task')
		expect(reason).toContain('stop it')
		expect(reason).toContain(JA_NEXT_FORM)
		expect(reply_close.build_pending_reason('en')).toContain(EN_NEXT_FORM)
	})

	it.each(['次の一手: 完了通知を待つ', NEXT_REVIEW])(
		'passes a %s close while work is pending',
		(close) => {
			expect(reply_close.reason_of(reply(close, AGENT_JA), '', 'ja', PENDING)).toBeUndefined()
		},
	)

	it('stays quiet on a pending none close when the prompt could not be read', () => {
		expect(reply_close.is_premature(reply(NEXT_NONE_EN, AGENT_EN), undefined, true)).toBe(false)
	})
})

// joshuafolkken/kit#9638: while a delegated report is out, the reply holds only settled answers.
describe('reply_close.waiting_reason', () => {
	const WAIT_NEXT = '次の一手: 調査 2 件の戻りを待つ'

	it('sends back a multi-line reply while a delegated report is out', () => {
		const reason = reply_close.waiting_reason(reply(NEXT_REVIEW), '', true, 'ja')

		expect(reason).toContain(reply_close.WAITING_OPENING)
		expect(reason).toContain(SECTION_CITATION)
	})

	it('asks for the next-step line, the agent line above it only when something changed', () => {
		const reason = reply_close.waiting_reason(reply(NEXT_REVIEW), '', true, 'ja')

		expect(reason).toContain(
			'send only `次の一手:` naming the wait, `エージェント指示:` above it only on a new gap or held change',
		)
	})

	it.each([
		['the two close lines', `${AGENT_JA}\n${WAIT_NEXT}`],
		['a lone next-step line', WAIT_NEXT],
	])('passes %s naming the wait', (_name, message) => {
		expect(reply_close.waiting_reason(message, '', true, 'ja')).toBeUndefined()
	})

	it('passes the close lines listing the pending user decisions', () => {
		expect(reply_close.waiting_reason(PENDING_DECISIONS, '', true, 'ja')).toBeUndefined()
	})

	it('lists the pending user decisions below the next-step line without a table', () => {
		const reason = reply_close.waiting_reason(reply(NEXT_REVIEW), '', true, 'ja')

		expect(reason).toContain('pending decisions: labels below `次の一手:`, no table')
	})

	it('passes a multi-line reply once every report is back', () => {
		expect(reply_close.waiting_reason(reply(NEXT_REVIEW), '', false, 'ja')).toBeUndefined()
	})

	it('stays quiet on a waiting reply when the prompt could not be read', () => {
		expect(reply_close.waiting_reason(reply(NEXT_REVIEW), undefined, true, 'ja')).toBeUndefined()
	})
})

// The decision table goes on the reply to the user's message; a wait-turn reply lists the labels only.
describe('reply_close.waiting_reason — a table above the wait close lines', () => {
	it('sends back a decision table above the close lines', () => {
		const table = '| # | 何の話か |\n| --- | --- |\n| F2 | 採用 |\n| F3 | 採用 |'

		expect(
			reply_close.waiting_reason(`${table}\n\n${PENDING_DECISIONS}`, '', true, 'ja'),
		).toContain(reply_close.WAITING_OPENING)
	})

	it('passes a label item with text joined to the label', () => {
		const close = `${AGENT_JA}\n次の一手: D1 を決める\n- D1を承認するか: ユーザーが判断`

		expect(reply_close.waiting_reason(close, '', true, 'ja')).toBeUndefined()
	})
})

// The wait reply is the two close lines, each within the quiet-notice limit.
describe('reply_close.waiting_reason — a wait reply short of the close', () => {
	it('sends back a close line longer than the quiet-notice limit', () => {
		const long = `${AGENT_JA}\n次の一手: ${'a'.repeat(reply_close.QUIET_NOTICE_LIMIT)}`

		expect(reply_close.waiting_reason(long, '', true, 'ja')).toContain(reply_close.WAITING_OPENING)
	})

	it.each([
		['a plain wait line', '調査 2 件の戻りを待っている'],
		['the agent line alone', AGENT_JA],
	])('sends back %s without the next-step line', (_name, message) => {
		expect(reply_close.waiting_reason(message, '', true, 'ja')).toContain(
			reply_close.WAITING_OPENING,
		)
	})
})

// A refused reply is already on screen: a resend would show the person the same reply twice.
describe('reply_close.waiting_reason — the refused reply is already shown', () => {
	it('asks for the close lines of the wait, never a resend of the shown reply', () => {
		const reason = reply_close.waiting_reason(reply(NEXT_REVIEW), '', true, 'ja')

		expect(reason).toContain(
			"from the person's last prompt is back. Your reply is already shown: send only `次の一手:`",
		)
		expect(reason).not.toMatch(/resend|unchanged/u)
	})

	it('ends its remedy with the ban on repeating the previous reply', () => {
		const reason = reply_close.waiting_reason(reply(NEXT_REVIEW), '', true, 'ja')

		expect(reason).toContain('— do not repeat your previous reply:')
	})
})

// The wait remedy names the next-step label the appended close note names, in the session language.
describe('reply_close.waiting_reason — the session language', () => {
	it('names the close labels of an English session', () => {
		const reason = reply_close.waiting_reason(reply(NEXT_REVIEW), '', true, 'en')

		expect(reason).toContain('`Next:` naming the wait, `Agent instructions:` above it')
		expect(reason).not.toContain('次の一手')
	})
})

// A line right after a list item joins that item, so the close names the agent line before the
// next-step line the pending decisions are listed under.
describe('reply_close close order', () => {
	it.each([
		['ja', JA_AGENT_FORM, JA_NEXT_FORM],
		['en', EN_AGENT_FORM, EN_NEXT_FORM],
	])('names the agent line before the next-step line in %s', (lang, agent, next) => {
		const note = reply_close.close_note(lang)

		expect(note.indexOf(agent)).toBeLessThan(note.indexOf(next))
	})

	it('passes the documented order with the decisions listed last', () => {
		const message = reply(AGENT_JA, '次の一手: F1 を決める', '- F2 の採否')

		expect(reply_close.is_open(message, '')).toBe(false)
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

// joshuafolkken/kit#9662: every numbered row that waits on the user is cited on the close.
const HOOK_BREVITY_LIMIT = 400
const TABLE = [
	'| # | 件 | 推奨 |',
	'| 1 | 別リポジトリの起票 | 推奨: 起票 |',
	'| 2 | josh-sound の起票 | 推奨: 見送り |',
	'| 3 | 完了した作業 | — |',
]
const LIST = ['1. マージの承認を待つ', '2. 調べ終えた', '3. Decide the label']
const NEXT_WAIT = 'Next: wait'
const LIST_OMITTED = 'Rows left out: 1, 3.'
const NONE_OFFER = `\`${NEXT_NONE_EN}\``

function rows_reply(rows: ReadonlyArray<string>, close: string): string {
	return [BODY, '', ...rows, '', close, AGENT_EN].join('\n')
}

describe('reply_close.reason_of — numbered rows left off the close', () => {
	it('refuses a close citing only part of the recommended table rows', () => {
		const reason = reply_close.reason_of(rows_reply(TABLE, '次の一手: 1 を起票'), '', 'ja', SETTLED)

		expect(reason?.startsWith(reply_close.OMITTED_OPENING)).toBe(true)
		expect(reason).toContain('Rows left out: 2.')
		expect(reason).toContain(JA_NEXT_FORM)
	})

	it('refuses a list whose decision or approval rows are left out, naming them', () => {
		const reason = reply_close.reason_of(rows_reply(LIST, NEXT_WAIT), '', 'en', SETTLED)

		expect(reason).toContain(LIST_OMITTED)
		expect(reason).toContain(EN_NEXT_FORM)
	})

	it.each([
		['a next-step line', '次の一手: 1 を起票、2 は見送り'],
		['a list under the next-step line', '次の一手: 1 を起票\n- 2 は見送りでよいか'],
	])('passes every waiting row cited on %s', (_name, close) => {
		expect(reply_close.reason_of(rows_reply(TABLE, close), '', 'ja', SETTLED)).toBeUndefined()
	})
})

describe('reply_close.reason_of — numbered rows: quiet cases and length', () => {
	it('leaves the rows unchecked when the prompt could not be read', () => {
		const message = rows_reply(LIST, NEXT_REVIEW)

		expect(reply_close.reason_of(message, undefined, 'en', SETTLED)).toBeUndefined()
	})

	it('keeps the refusal within the hook-brevity limit', () => {
		const reason = reply_close.reason_of(rows_reply(TABLE, NEXT_REVIEW), '', 'ja', SETTLED) ?? ''

		expect(reason.length).toBeGreaterThan(0)
		expect(reason.length).toBeLessThanOrEqual(HOOK_BREVITY_LIMIT)
	})

	it.each([
		['a table row', '| 1 | Issue 修正済み | 判断: 不要 |'],
		['a list row', '1. 承認は不要'],
	])('passes %s that says nothing waits', (_name, row) => {
		expect(reply_close.reason_of(rows_reply([row], NEXT_REVIEW), '', 'ja', SETTLED)).toBeUndefined()
	})

	it('refuses a left-out row that waits on an action of the user', () => {
		const message = rows_reply(['1. ブラウザでの操作を待つ'], NEXT_REVIEW)

		expect(reply_close.reason_of(message, '', 'ja', SETTLED)).toContain('Rows left out: 1.')
	})

	it('refuses rows above a next-step line in the same paragraph', () => {
		const message = [BODY, '', ...LIST, NEXT_WAIT, AGENT_EN].join('\n')

		expect(reply_close.reason_of(message, '', 'en', SETTLED)).toContain(LIST_OMITTED)
	})
})

describe('reply_close.note_of — numbered rows', () => {
	it('names the left-out rows for a closed reply', () => {
		const note = reply_close.note_of(rows_reply(LIST, NEXT_WAIT), '', 'en', SETTLED)

		expect(note).toContain(LIST_OMITTED)
		expect(note).toContain(EN_NEXT_FORM)
	})

	it('offers only the next-step close for an open reply while work is pending', () => {
		const note = reply_close.note_of(BODY, '', 'en', PENDING)

		expect(note).toBe(reply_close.close_note('en', PENDING))
		expect(note).not.toContain(NONE_OFFER)
	})
})

// joshuafolkken/kit#9662: while work is pending the none value is not offered.
describe('reply_close close offered while work is pending', () => {
	it('drops the none value from the open-reply refusal', () => {
		const reason = reply_close.build_reason('en', PENDING)

		expect(reason).not.toContain(NONE_OFFER)
		expect(reason).toContain(EN_NEXT_FORM)
		expect(reason).toContain(EN_AGENT_FORM)
		expect(reply_close.reason_of(BODY, '', 'en', PENDING)).toBe(reason)
	})

	it('drops it from the close note too', () => {
		expect(reply_close.close_note('ja', PENDING)).not.toContain(`\`${NEXT_NONE_JA}\``)
		expect(reply_close.close_note('ja')).toContain(`\`${NEXT_NONE_JA}\``)
	})

	it('passes a next-only close while a delegated subagent is out, refuses it otherwise', () => {
		const message = reply(NEXT_REVIEW)

		expect(reply_close.reason_of(message, '', 'en', DELEGATED)).toBeUndefined()
		expect(reply_close.reason_of(message, '', 'en', PENDING)).toBe(
			reply_close.build_reason('en', PENDING),
		)
	})

	it('offers the agent line only when something changed while a delegated subagent is out', () => {
		const note = reply_close.close_note('en', DELEGATED)

		expect(note).toContain('with `Agent instructions: <instruction gaps>` above it only when')
		expect(note).not.toContain(NONE_OFFER)
		expect(reply_close.note_of(BODY, '', 'en', DELEGATED)).toBe(note)
	})

	it('exempts a next-only no-news reply on a notice turn while a delegated subagent is out', () => {
		expect(reply_close.is_quiet_notice(NEXT_REVIEW, true, DELEGATED)).toBe(true)
		expect(reply_close.is_quiet_notice(NEXT_REVIEW, true, PENDING)).toBe(false)
	})

	it('writes the pending refusal in English only for an English session', () => {
		const reason = reply_close.build_pending_reason('en')

		expect(reason).not.toContain('次の一手')
		expect(reason).toContain('Next:')
	})
})

// joshuafolkken/kit#9803: a close listing a decision on a turn the person opened needs a decision table.
const DECISION_CLOSE = ['次の一手: 次の作業を選ぶ', '- 2. ログを確かめる（推奨：実行）']

function decision_table_rows(column: string): ReadonlyArray<string> {
	return [`| 番号 | 何の話か | ${column} |`, '| --- | --- | --- |', '| 2 | ログの確認 | 実行 |']
}

const NOTICE = { ...SETTLED, is_notice_turn: true }
const RECOMMENDATION = '推奨と理由'
const OPERATIONAL = '推奨と理由（運用）'
const TABLE_EXCEPTION =
	'with a decision table above it only for a decision it lists that no table has shown'

function decision_reply(
	table: ReadonlyArray<string>,
	close: ReadonlyArray<string> = DECISION_CLOSE,
): string {
	return [BODY, '', ...table, '', AGENT_JA, ...close].join('\n')
}

describe('reply_close.reason_of — a close listing a decision with no decision table', () => {
	it('refuses a close list item recommending a step when the reply has no table', () => {
		const reason = reply_close.reason_of(decision_reply([]), '', 'ja', SETTLED)

		expect(reason).toBe(reply_close.build_table_reason())
		expect(reason?.startsWith(reply_close.TABLE_OPENING)).toBe(true)
	})

	it('refuses a reply whose only table names the recommended-action column', () => {
		const message = decision_reply(decision_table_rows('推奨対応'))

		expect(reply_close.reason_of(message, '', 'ja', SETTLED)).toBe(reply_close.build_table_reason())
	})

	it.each([
		['the recommendation column', decision_table_rows(RECOMMENDATION)],
		['the operational column', decision_table_rows(OPERATIONAL)],
	])('passes a reply with a table of %s', (_name, table) => {
		expect(reply_close.reason_of(decision_reply(table), '', 'ja', SETTLED)).toBeUndefined()
	})
})

// The incident: a progress report put proposals awaiting the user (D4, D5) in the 3-column "undecided"
// table and listed them under the close; an F decision table elsewhere hid the gap.
const FULL_HEADER = [
	'| 番号 | 何の話か | 今の状態 | 選択肢 | 推奨と理由 | 選んだ場合の作業 |',
	'|---|---|---|---|---|---|',
]
const F_TABLE = [...FULL_HEADER, '| F1 Q5 | 上限 | 固定 | (a) (b) | (a)。一つのため | 設定を足す |']
const D_TABLE = [
	'| 番号 | 未確定のこと | 推奨の扱いと理由 |',
	'|---|---|---|',
	'| D4 | test:related を広げる | 広げる |',
	'| D5 | Sonar の規則 id を出す | 出す |',
]
const LABEL_CLOSE = ['次の一手: 回答を待つ', '- D4・D5: あなたが判断']
const D_GAP = '(its table lacks 何の話か｜今の状態｜選択肢｜推奨と理由｜選んだ場合の作業)'

describe('reply_close.reason_of — a listed label with no row in a full decision table', () => {
	it('refuses labels only the 3-column undecided table shows, naming each and its missing columns', () => {
		const reason = reply_close.reason_of(
			decision_reply([...F_TABLE, '', ...D_TABLE], LABEL_CLOSE),
			'',
			'ja',
			SETTLED,
		)

		expect(reason).toBe(reply_close.build_table_reason([`D4 ${D_GAP}`, `D5 ${D_GAP}`]))
		expect(reason).toContain('Not a row of a decision table: D4 (its table lacks')
	})

	it('refuses a listed label no table shows at all', () => {
		const reason = reply_close.reason_of(decision_reply(F_TABLE, LABEL_CLOSE), '', 'ja', SETTLED)

		expect(reason).toContain('D4 (no table row), D5 (no table row)')
	})

	it.each([
		['every decision column', FULL_HEADER],
		[
			'every decision column, its recommendation one operational',
			[FULL_HEADER[0]?.replace('推奨と理由 ', '推奨と理由（運用） ') ?? '', FULL_HEADER[1] ?? ''],
		],
	])('passes labels that are rows of a table with %s', (_name, header) => {
		const table = [...header, '| D4 | a | b | c | d | e |', '| D5 | a | b | c | d | e |']

		expect(
			reply_close.reason_of(decision_reply(table, LABEL_CLOSE), '', 'ja', SETTLED),
		).toBeUndefined()
	})

	it('carries the label gap in the note another refusal carries', () => {
		const note = reply_close.note_of(decision_reply(D_TABLE, LABEL_CLOSE), '', 'ja', SETTLED)

		expect(note).toContain(`D5 ${D_GAP}`)
	})
})

describe('reply_close.reason_of — a close with no decision waiting on a table', () => {
	it.each([
		[
			'a recommendation on the agent line only',
			['エージェント指示: 推奨: 規則を足す', '次の一手: なし'],
		],
		['a decision already taken', [AGENT_JA, '次の一手: レビュー待ち', '- 判断不要', '- 承認済み']],
		['an action of the user', [AGENT_JA, '次の一手: ユーザーが操作する']],
		[
			'a recommendation on the next-step line only',
			[AGENT_JA, '次の一手: 推奨の A で実装を進める'],
		],
	])('passes a close with %s', (_name, close) => {
		const message = [BODY, '', ...close].join('\n')

		expect(reply_close.reason_of(message, '', 'ja', SETTLED)).toBeUndefined()
	})

	it('passes a reply on a notice turn', () => {
		expect(reply_close.reason_of(decision_reply([]), '', 'ja', NOTICE)).toBeUndefined()
	})

	it('passes a reply with a Recommended: decision', () => {
		const message = `${decision_reply([])}\n\nRecommended: run the check`

		expect(reply_close.reason_of(message, '', 'ja', SETTLED)).toBeUndefined()
	})
})

describe('reply_close refusals let the rewrite carry a decision table', () => {
	it.each([
		['the open-reply refusal', reply_close.build_reason('ja')],
		[
			'the omission refusal',
			reply_close.reason_of(rows_reply(TABLE, NEXT_REVIEW), '', 'ja', SETTLED),
		],
	])('lets %s carry a table only for a decision no table has shown', (_name, reason) => {
		expect(reason).toContain(TABLE_EXCEPTION)
	})

	it('asks for the table in the note another refusal carries for a table-owed reply', () => {
		const note = reply_close.note_of(decision_reply([]), '', 'ja', SETTLED)

		expect(note).toContain('Send the table (番号｜何の話か｜今の状態｜選択肢｜推奨と理由｜')
		expect(note.endsWith('above the close paragraph.')).toBe(true)
		expect(reply_close.note_of(decision_reply([]), '', 'ja', NOTICE)).toBe('')
	})

	it('keeps the table refusal within the hook-brevity limit', () => {
		expect(reply_close.build_table_reason().length).toBeLessThanOrEqual(HOOK_BREVITY_LIMIT)
	})
})
