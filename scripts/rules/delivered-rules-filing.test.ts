import { agent_headless } from '#scripts/agent/agent-headless'
import { refusal_rule_id } from '#scripts/hooks/refusal-rule-id'
import { delivered_rules_harness } from '#tools/rules/delivered-rules-harness'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { delivered_rules } from './delivered-rules'
import {
	BODY_READ_COMMAND,
	DIRECT_FILING_API_COMMAND,
	DIRECT_FILING_COMMAND,
	FILING_COMMAND,
	filings_tail,
} from './delivered-rules-fixture'

// joshuafolkken/kit#2119 / joshuafolkken/kit#2808: the delivery of the filing rules. A hand-built
// filing is refused by `direct-filing` on every occurrence. The filing cap, the WIP cap and the fold
// question are the command's own steps (joshuafolkken/kit#3423, joshuafolkken/kit#4750), so no row
// delivers them. The payload machinery is shared with `delivered-rules.test.ts` through
// `delivered-rules-harness.ts`.

const NOW_MS = 1_700_000_000_000
const A_LATER_MS = NOW_MS + 1
const ELEVEN_FILINGS = 11
const harness = delivered_rules_harness.create_harness('rule-guard-filing-')
const { payload_of } = harness

beforeEach(() => {
	process.env[delivered_rules.SWITCH_ENV_KEY] = ''
})

afterAll(() => {
	harness.cleanup()
})

describe('delivered_rules.delivery — a direct filing is refused and pointed at issue:file', () => {
	it.each([
		['gh-issue-create', DIRECT_FILING_COMMAND],
		['gh-api', DIRECT_FILING_API_COMMAND],
	])('refuses the %s spelling on every occurrence', (label, command) => {
		const payload = payload_of(`direct-${label}`, command)

		expect(delivered_rules.delivery(payload, NOW_MS)).toBe(delivered_rules.DIRECT_FILING_REASON)
		expect(delivered_rules.delivery(payload, A_LATER_MS)).toBe(delivered_rules.DIRECT_FILING_REASON)
	})

	// joshuafolkken/kit#9893: the hook ledger names the refusal's line by this id.
	it('notes the refusing row id for the refusal text', () => {
		const reason = delivered_rules.delivery(payload_of('noted-id', DIRECT_FILING_COMMAND), NOW_MS)

		expect(refusal_rule_id.of(reason ?? '')).toBe('direct-filing')
	})

	it('names the command that files instead', () => {
		expect(delivered_rules.DIRECT_FILING_REASON).toContain('pnpm josh issue:file')
	})

	it('does not refuse the issue:file call itself', () => {
		const reason = delivered_rules.delivery(payload_of('through-command', FILING_COMMAND), NOW_MS)

		expect(reason).not.toBe(delivered_rules.DIRECT_FILING_REASON)
	})

	// A `#N` entry is handed an Issue that already exists: reading or updating it is not a filing.
	it.each([
		['a body read', BODY_READ_COMMAND],
		['a title PATCH', 'gh api -X PATCH repos/joshuafolkken/kit/issues/1319 -f title="x"'],
	])('does not refuse %s', (label, command) => {
		const reason = delivered_rules.delivery(payload_of(`not-a-filing-${label}`, command), NOW_MS)

		expect(reason).not.toBe(delivered_rules.DIRECT_FILING_REASON)
	})
})

describe('delivered_rules.delivery — an issue:file call reaches the command', () => {
	// joshuafolkken/kit#7293: an interactive session's unasked filing is refused (`unasked-filing`), so
	// these cases run as the kit-launched headless session that files without asking.
	beforeEach(() => {
		Object.assign(process.env, agent_headless.environment())
	})

	// joshuafolkken/kit#4750: the filing cap counts per originating work item on the event stream, as
	// `issue:file`'s own step, so no row counts the session transcript's filings against one ceiling.
	it('lets an eleventh filing on the transcript through to the command', () => {
		const tail = filings_tail(ELEVEN_FILINGS)

		expect(
			delivered_rules.delivery(payload_of('past-ten', FILING_COMMAND, 'Bash', tail), NOW_MS),
		).toBeUndefined()
	})

	// joshuafolkken/kit#3423: a second filing the run has not folded reaches the command, which asks
	// the fold question itself, rather than being refused first.
	it('lets a second filing through to the command', () => {
		const payload = payload_of('second-filing', FILING_COMMAND, 'Bash', filings_tail(1))

		expect(delivered_rules.delivery(payload, NOW_MS)).toBeUndefined()
	})
})

// joshuafolkken/kit#9954: an interactive session's answer to the reply's decision table is the filing
// instruction when an option it picks files.
const HANDOFF_NEW = 'pnpm josh run:handoff kickoff new --brief-file /tmp/table-answer-brief.md'
const TIMESTAMP = '2026-12-19T00:00:00.000Z'
// joshuafolkken/kit#10004: a work cell files only through the fixed filing mark.
const FILING_WORK = '調査する。起票: あり'

function reply_line(text: string): string {
	return JSON.stringify({
		type: 'assistant',
		message: { role: 'assistant', content: [{ type: 'text', text }] },
	})
}

function user_line(content: string, kind?: string): string {
	const origin = kind === undefined ? {} : { origin: { kind } }

	return JSON.stringify({
		type: 'user',
		timestamp: TIMESTAMP,
		...origin,
		message: { role: 'user', content },
	})
}

function decision_reply(recommended_work: string): string {
	return [
		'判断をお願いします。',
		'',
		'| 番号 | 何の話か | 今の状態 | 選択肢 | 推奨と理由（運用） | 選んだ場合の作業 |',
		'| --- | --- | --- | --- | --- | --- |',
		`| 44 | 遅いテスト | 未調査 | a: 調べる / b: 見送る | a — 原因が要る | a: ${recommended_work} / b: なし |`,
		`| 46 | 遅い起動 | 未調査 | a: 調べる / b: 見送る | b — 頻度が低い | a: ${FILING_WORK} / b: なし |`,
	].join('\n')
}

function is_unasked(name: string, lines: ReadonlyArray<string>): boolean {
	const payload = payload_of(`table-answer-${name}`, HANDOFF_NEW, 'Bash', lines.join('\n'))

	return refusal_rule_id.of(delivered_rules.delivery(payload, NOW_MS) ?? '') === 'unasked-filing'
}

describe('delivered_rules.delivery — an answer to a decision table', () => {
	beforeEach(() => {
		Reflect.deleteProperty(process.env, agent_headless.KEY)
	})

	it.each([
		['number-letter', '46 a'],
		['recommendation', 'どちらも推奨で'],
		['おすすめ', '全ておすすめで'],
	])('lets a %s answer whose option files through', (name, answer) => {
		const lines = [reply_line(decision_reply(FILING_WORK)), user_line(answer)]

		expect(is_unasked(name, lines)).toBe(false)
	})

	it('refuses a recommendation answer whose recommended work does not file', () => {
		const lines = [reply_line(decision_reply('テストを速くする')), user_line('推奨で')]

		expect(is_unasked('not-filing', lines)).toBe(true)
	})

	it('refuses the recommended-word answer on a turn with no decision table', () => {
		const lines = [reply_line('どうしますか。'), user_line('全ておすすめで')]

		expect(is_unasked('no-table', lines)).toBe(true)
	})

	it('lets the filing through on the notice turn a delegated investigation opens after the answer', () => {
		const lines = [
			reply_line(decision_reply(FILING_WORK)),
			user_line('どちらも推奨で'),
			reply_line('調査を委譲しました。'),
			user_line('<task-notification>done</task-notification>', 'task-notification'),
		]

		expect(is_unasked('notice-turn', lines)).toBe(false)
	})
})

describe('delivered_rules.delivery — a decision-table answer that does not ask for filing', () => {
	beforeEach(() => {
		Reflect.deleteProperty(process.env, agent_headless.KEY)
	})

	it.each([
		['a work cell marked with no filing', '調査する。起票: なし', '44 a'],
		['a work cell naming filing without the mark', '調査してから起票', '44 a'],
		['a declining work cell', '起票しない', '44 a'],
		['a work cell that files nothing', '調査のみ（起票なし）', '44 a'],
		['a polite declining work cell', '起票しません', '44 a'],
		['a question about the recommendation', FILING_WORK, '推奨の理由を教えて'],
		['a declined recommendation', FILING_WORK, '推奨じゃなく 44 b で'],
		['a row number under another letter', FILING_WORK, 'F44 a'],
	])('refuses an answer picking %s', (name, work, answer) => {
		const lines = [reply_line(decision_reply(work)), user_line(answer)]

		expect(is_unasked(name, lines)).toBe(true)
	})
})
