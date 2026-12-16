import { describe, expect, it } from 'vitest'
import { answered_decision } from './answered-decision'
import { stop_rules } from './stop-rules'
import { stop_rules_fixture } from './stop-rules-fixture'

// joshuafolkken/kit#9845: the person answered D1 and the next reply listed D1 again for confirmation.

const TIMESTAMP = '2026-12-16T00:00:00.000Z'
const ANSWER = 'D1 起票'
const TABLE = [
	'| 番号 | 何の話か | 推奨と理由 |',
	'| --- | --- | --- |',
	'| D1 | 不具合 A | 起票する |',
	'| D2 | 不具合 B | 見送る |',
].join('\n')
const RELISTING_REPLY = `${TABLE}\n\n次の一手: 判断待ち\n- D1 起票の承認`
const NEW_TABLE_REPLY = ['| 番号 | 推奨と理由 |', '| --- | --- |', '| E1 | 直す |'].join('\n')

function reply_line(text: string): string {
	return JSON.stringify({
		type: 'assistant',
		message: { role: 'assistant', content: [{ type: 'text', text }] },
	})
}

function prompt_line(content: string): string {
	return JSON.stringify({ type: 'user', timestamp: TIMESTAMP, message: { role: 'user', content } })
}

function send_back_line(reason: string): string {
	return prompt_line(`Stop hook feedback:\n${reason}`)
}

// The table, then the person's prompt.
function after_table(prompt: string): ReadonlyArray<string> {
	return [reply_line(TABLE), prompt_line(prompt)]
}

function labels_of(message: string, lines: ReadonlyArray<string>): ReadonlyArray<string> {
	return answered_decision.repeated_asks(message, lines.join('\n')).map(({ label }) => label)
}

describe('answered_decision.repeated_asks — an answered label', () => {
	it('finds a label the person answered after the table that showed it', () => {
		const tail = after_table(ANSWER).join('\n')

		expect(answered_decision.repeated_asks(RELISTING_REPLY, tail)).toStrictEqual([
			{ label: 'D1', answer: ANSWER },
		])
	})

	it('reads several labels answered in one clause', () => {
		expect(labels_of(TABLE, after_table('D1, D2 全てあなたの推奨で'))).toStrictEqual(['D1', 'D2'])
	})

	it('reads a label listed under the next-step line', () => {
		const message = '結果です。\n\n次の一手: 判断待ち\n- D1 の確認'

		expect(labels_of(message, after_table(ANSWER))).toStrictEqual(['D1'])
	})
})

describe('answered_decision.repeated_asks — nothing re-asked', () => {
	it.each([
		['a question about the label', 'D1 はどういう意味？'],
		['a quoted label', '「D1 起票」と書いたのは別件'],
		['no label at all', '続けて'],
		['a request to explain the label', 'D1 を詳しく説明して'],
		['a request in English', 'explain D1 first'],
		['a deferral of the label', 'D1 は保留'],
		['a deferral to later', 'D1 は後で決める'],
	])('finds nothing for %s', (_name, prompt) => {
		expect(labels_of(TABLE, after_table(prompt))).toStrictEqual([])
	})

	it('finds nothing for a label no earlier table showed', () => {
		expect(labels_of(TABLE, [prompt_line(ANSWER)])).toStrictEqual([])
	})

	it('finds nothing once a later table showed the label again', () => {
		const tail = [...after_table(ANSWER), reply_line(TABLE), prompt_line('続けて')]

		expect(labels_of(TABLE, tail)).toStrictEqual([])
	})

	it('finds nothing for a reply listing other labels', () => {
		expect(labels_of(NEW_TABLE_REPLY, after_table(ANSWER))).toStrictEqual([])
	})

	it('finds nothing for a close item saying nothing waits', () => {
		const message = '結果です。\n\n次の一手: なし\n- D1 起票済み'

		expect(labels_of(message, after_table(ANSWER))).toStrictEqual([])
	})

	it('does not read a Stop-hook send-back naming the label as an answer', () => {
		const tail = [reply_line(TABLE), send_back_line(`D1: 「${ANSWER}」`)]

		expect(labels_of(TABLE, tail)).toStrictEqual([])
	})
})

describe('stop_rules.stop_outcome — an answered decision', () => {
	const ASKS = [{ label: 'D1', answer: ANSWER }]

	it('sends back a reply re-asking an answered decision, with the answer', () => {
		const outcome = stop_rules.stop_outcome(stop_rules_fixture.context({ repeated_asks: ASKS }))

		expect(outcome.reason).toContain(answered_decision.OPENING)
		expect(outcome.reason).toContain(`D1: 「${ANSWER}」`)
	})

	it('stays silent in an unattended session', () => {
		const context = stop_rules_fixture.context({ repeated_asks: ASKS, lane_child: true })

		expect(stop_rules.stop_outcome(context).reason).toBeUndefined()
	})

	it('stays silent when nothing is re-asked', () => {
		expect(stop_rules.stop_outcome(stop_rules_fixture.context({})).reason).toBeUndefined()
	})
})
