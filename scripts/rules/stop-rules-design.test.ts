import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { transcript_tail } from '#scripts/time-runtime/transcript-tail'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { design_stop } from './design-consultation'
import { stop_rules } from './stop-rules'
import { stop_rules_fixture } from './stop-rules-fixture'

const { context } = stop_rules_fixture
const DECIDED = 'Auto-decided: `a` over `b` because `c`.'
const DESIGN_AGENT = 'design-consultant'

describe('stop_outcome design consultation', () => {
	it('sends the design reason when a decision has no design-unit dispatch', () => {
		const outcome = stop_rules.stop_outcome(context({ design_consulted: false, message: DECIDED }))

		expect(outcome.reason).toContain(design_stop.reason())
	})

	it('is quiet once the unit was consulted, or with no signal', () => {
		const consulted = stop_rules.stop_outcome(context({ message: DECIDED }))
		const plain = stop_rules.stop_outcome(context({ design_consulted: false, message: 'done' }))

		expect(consulted.reason ?? '').not.toContain(DESIGN_AGENT)
		expect(plain.reason ?? '').not.toContain(DESIGN_AGENT)
	})
})

const TIMESTAMP = '2026-12-12T00:00:00.000Z'
const MAIN_MODEL = 'claude-opus-5-5'

function user_line(content: string, origin?: string): string {
	const message = { role: 'user', content }
	const kind = origin === undefined ? {} : { origin: { kind: origin } }

	return JSON.stringify({ type: 'user', timestamp: TIMESTAMP, message, ...kind })
}

function assistant_line(block: Record<string, unknown>): string {
	const message = { model: MAIN_MODEL, content: [block] }

	return JSON.stringify({ type: 'assistant', timestamp: TIMESTAMP, message })
}

const DISPATCH = assistant_line({
	type: 'tool_use',
	id: 'toolu_1',
	name: 'Agent',
	input: { subagent_type: DESIGN_AGENT, model: 'fable', prompt: 'weigh it' },
})
const TABLE_REPLY = assistant_line({ type: 'text', text: '| 案 | 推奨と理由 |' })
const DECIDED_REPLY = assistant_line({ type: 'text', text: DECIDED })
const ASKED = user_line('設計: layout')
const AGENT_ID = 'a0123456789abcdef'
const INVESTIGATOR_ID = 'a1111111111111111'

// The background launch result the harness writes for a dispatch, naming its agent.
function launched_line(call: string, agent: string): string {
	const result = {
		type: 'tool_result',
		tool_use_id: call,
		content: `Async agent launched successfully.\nagentId: ${agent} (internal ID)`,
	}
	const message = { role: 'user', content: [result] }

	return JSON.stringify({ type: 'user', timestamp: TIMESTAMP, message })
}

function hand_back_text(agent: string): string {
	return `<agent-message from="${agent}">\n[Subagent hand-back] recommend A`
}

// A notice delivered mid-turn: the harness records it as a `queued_command` attachment line.
function queued_line(prompt: string): string {
	const attachment = { type: 'queued_command', prompt, origin: { kind: 'peer' } }

	return JSON.stringify({ type: 'attachment', timestamp: TIMESTAMP, attachment })
}

const LAUNCHED = launched_line('toolu_1', AGENT_ID)
const HAND_BACK = user_line(hand_back_text(AGENT_ID), 'peer')
const QUEUED_HAND_BACK = queued_line(hand_back_text(AGENT_ID))
const DESIGN_NOTICE =
	'<task-notification>\n<tool-use-id>toolu_1</tool-use-id>\n</task-notification>'
const OTHER_NOTICE = user_line(DESIGN_NOTICE.replace('toolu_1', 'toolu_9'), 'task-notification')
const INVESTIGATE = assistant_line({
	type: 'tool_use',
	id: 'toolu_2',
	name: 'Agent',
	input: { subagent_type: 'investigator', model: 'sonnet', prompt: 'look it up' },
})
const INVESTIGATOR_LAUNCHED = launched_line('toolu_2', INVESTIGATOR_ID)
const INVESTIGATOR_HAND_BACK = queued_line(hand_back_text(INVESTIGATOR_ID))
// The line the harness writes when another Stop rule sends the reply back.
const STOP_FEEDBACK = user_line('Stop hook feedback:\n⛔ another rule: rewrite the reply')

describe('design_stop.is_consulted across a hand-back', () => {
	it('counts the dispatch before a design-consultant hand-back that opened this turn', () => {
		const tail = [ASKED, DISPATCH, LAUNCHED, HAND_BACK, TABLE_REPLY].join('\n')

		expect(design_stop.is_consulted(tail, {})).toBe(true)
	})

	it('counts the dispatch whose task notification opened this turn', () => {
		const notice = OTHER_NOTICE.replace('toolu_9', 'toolu_1')
		const tail = [ASKED, DISPATCH, LAUNCHED, notice, TABLE_REPLY].join('\n')

		expect(design_stop.is_consulted(tail, {})).toBe(true)
	})

	it('does not count an earlier dispatch for a new decision on a turn another notice opened', () => {
		const tail = [ASKED, DISPATCH, LAUNCHED, HAND_BACK, TABLE_REPLY, OTHER_NOTICE, DECIDED_REPLY]

		expect(design_stop.is_consulted(tail.join('\n'), {})).toBe(false)
	})

	it('counts the dispatch whose hand-back arrives after a later prompt from the person', () => {
		const tail = [ASKED, DISPATCH, LAUNCHED, user_line('まだ?'), HAND_BACK, TABLE_REPLY].join('\n')

		expect(design_stop.is_consulted(tail, {})).toBe(true)
	})

	it('counts the dispatch whose hand-back is queued into a turn another report opened', () => {
		const tail = [ASKED, DISPATCH, LAUNCHED, OTHER_NOTICE, QUEUED_HAND_BACK, TABLE_REPLY]

		expect(design_stop.is_consulted(tail.join('\n'), {})).toBe(true)
	})

	it('counts the dispatch whose task notification is queued into the turn', () => {
		const tail = [ASKED, DISPATCH, LAUNCHED, OTHER_NOTICE, queued_line(DESIGN_NOTICE), TABLE_REPLY]

		expect(design_stop.is_consulted(tail.join('\n'), {})).toBe(true)
	})

	it('does not count a queued hand-back from an agent that is not the design unit', () => {
		const tail = [ASKED, INVESTIGATE, INVESTIGATOR_LAUNCHED, OTHER_NOTICE, INVESTIGATOR_HAND_BACK]

		expect(design_stop.is_consulted([...tail, TABLE_REPLY].join('\n'), {})).toBe(false)
	})

	it('does not count a dispatch from before the person’s next prompt', () => {
		const tail = [ASKED, DISPATCH, user_line('設計: other'), TABLE_REPLY].join('\n')

		expect(design_stop.is_consulted(tail, {})).toBe(false)
	})
})

const TABLE_AB = '| 案 | 推奨と理由 |\n| --- | --- |\n| A | 推奨 |\n| B | 次点 |'
const TABLE_ABC = `${TABLE_AB}\n| C | 新案 |`
const SHOWN = assistant_line({
	type: 'text',
	text: `比較です。\n\n${TABLE_AB}\n\nどれにしますか。`,
})
const PERSON_FOLLOW_UP = user_line('どれがいい?')

describe('design_stop.is_decision_repeated', () => {
	it('holds when an earlier turn showed every label, whether a notice or the person opened this one', () => {
		const by_notice = [ASKED, SHOWN, OTHER_NOTICE].join('\n')
		const by_person = [ASKED, SHOWN, PERSON_FOLLOW_UP].join('\n')

		expect(design_stop.is_decision_repeated(TABLE_AB, by_notice)).toBe(true)
		expect(design_stop.is_decision_repeated(TABLE_AB, by_person)).toBe(true)
	})

	it('does not hold for an added label, a table shown only this turn, or no earlier table', () => {
		const prior = [ASKED, SHOWN, OTHER_NOTICE].join('\n')
		const same_turn = [ASKED, SHOWN].join('\n')
		const no_table = [ASKED, DECIDED_REPLY, OTHER_NOTICE].join('\n')

		expect(design_stop.is_decision_repeated(TABLE_ABC, prior)).toBe(false)
		expect(design_stop.is_decision_repeated(TABLE_AB, same_turn)).toBe(false)
		expect(design_stop.is_decision_repeated(TABLE_AB, no_table)).toBe(false)
	})

	it('does not hold for a table another rule sent back earlier in this turn', () => {
		const sent_back = [ASKED, SHOWN, STOP_FEEDBACK].join('\n')

		expect(design_stop.is_decision_repeated(TABLE_AB, sent_back)).toBe(false)
	})

	it('does not hold for a table an earlier turn wrote only in a send-back rewrite', () => {
		const rewritten = [ASKED, STOP_FEEDBACK, SHOWN, OTHER_NOTICE].join('\n')
		const shown_again = [ASKED, STOP_FEEDBACK, SHOWN, PERSON_FOLLOW_UP, SHOWN, OTHER_NOTICE]

		expect(design_stop.is_decision_repeated(TABLE_AB, rewritten)).toBe(false)
		expect(design_stop.is_decision_repeated(TABLE_AB, shown_again.join('\n'))).toBe(true)
	})
})

// The stop the hook builds for a turn with no design dispatch whose reply is the message, after an
// earlier turn's reply line `shown`.
function undispatched_reason(message: string, shown = SHOWN): string {
	const tail = [ASKED, shown, OTHER_NOTICE].join('\n')
	const decision_repeated = design_stop.is_decision_repeated(message, tail)
	const outcome = stop_rules.stop_outcome(
		context({ design_consulted: false, decision_repeated, notice_turn: true, message }),
	)

	return outcome.reason ?? ''
}

describe('stop_outcome on a repeated decision table', () => {
	it('does not refuse a table that repeats an earlier turn', () => {
		expect(undispatched_reason(TABLE_AB)).not.toContain(design_stop.reason())
	})

	it('still refuses a repeated table with an Auto-decided line, and a table with a new label', () => {
		expect(undispatched_reason(`${TABLE_AB}\n\n${DECIDED}`)).toContain(design_stop.reason())
		expect(undispatched_reason(TABLE_ABC)).toContain(design_stop.reason())
	})
})

// A decision table with a current-state column between the label and the recommendation.
function state_table(label: string, state: string, recommendation: string): string {
	return `| 案 | 今の状態 | 推奨と理由 |\n| --- | --- | --- |\n| **${label}** | ${state} | ${recommendation} |`
}

const STATE_SHOWN = assistant_line({ type: 'text', text: state_table('A', '未着手', '推奨: 単純') })

describe('stop_outcome on a decision table keyed on its recommendation cell', () => {
	it('does not refuse the same label and recommendation with only the current state changed', () => {
		const message = state_table('A', '実装中', ' `推奨: 単純` ')

		expect(undispatched_reason(message, STATE_SHOWN)).not.toContain(design_stop.reason())
	})

	it('refuses a changed recommendation under the same label, and a new label', () => {
		const changed = state_table('A', '未着手', '推奨: 速い')
		const added = state_table('B', '未着手', '推奨: 単純')

		expect(undispatched_reason(changed, STATE_SHOWN)).toContain(design_stop.reason())
		expect(undispatched_reason(added, STATE_SHOWN)).toContain(design_stop.reason())
	})
})

// A suffixed header is an operational column: only the exact `DECISION_COLUMN` cell marks a design decision.
const SUFFIXED_TABLE = '| 案 | 推奨と理由（効果・リスク） |\n| --- | --- |\n| A | 推奨 |'
const SUFFIXED_SHOWN = assistant_line({ type: 'text', text: SUFFIXED_TABLE })

describe('stop_outcome on a decision table with a suffixed header', () => {
	it('does not refuse the suffixed table repeated from an earlier turn', () => {
		expect(undispatched_reason(SUFFIXED_TABLE, SUFFIXED_SHOWN)).not.toContain(design_stop.reason())
	})

	it('does not refuse the suffixed table the first time it is shown', () => {
		expect(undispatched_reason(SUFFIXED_TABLE, DECIDED_REPLY)).not.toContain(design_stop.reason())
	})
})

describe('design_stop.is_consulted across a Stop-hook send-back', () => {
	it('counts a foreground dispatch made before another rule sent the reply back', () => {
		const tail = [ASKED, DISPATCH, DECIDED_REPLY, STOP_FEEDBACK, TABLE_REPLY].join('\n')

		expect(design_stop.is_consulted(tail, {})).toBe(true)
	})

	it('counts the dispatch whose hand-back opened the turn a send-back interrupted', () => {
		const tail = [ASKED, DISPATCH, LAUNCHED, HAND_BACK, DECIDED_REPLY, STOP_FEEDBACK, TABLE_REPLY]

		expect(design_stop.is_consulted(tail.join('\n'), {})).toBe(true)
	})

	it('still refuses a send-back turn with no dispatch since the person’s prompt', () => {
		const tail = [DISPATCH, ASKED, DECIDED_REPLY, STOP_FEEDBACK, TABLE_REPLY].join('\n')

		expect(design_stop.is_consulted(tail, {})).toBe(false)
	})
})

// The result a foreground dispatch gets: the unit's report itself, not a launch receipt.
function result_line(content: string, is_error?: boolean): string {
	const result = { type: 'tool_result', tool_use_id: 'toolu_1', content, is_error }
	const message = { role: 'user', content: [result] }

	return JSON.stringify({ type: 'user', timestamp: TIMESTAMP, message })
}

const ANSWERED = result_line(hand_back_text(AGENT_ID))
// A report that quotes a launch receipt mid-text is still the unit's answer.
const QUOTING = result_line('recommend A; the earlier Async agent launched receipt was a retry')
// A call a hook refused: its result is the refusal, not an answer.
const REFUSED = result_line('⛔ refused by a PreToolUse hook', true)

describe('design_stop.is_answered', () => {
	it('holds after a foreground result, or a background dispatch whose hand-back opened the turn', () => {
		const foreground = [ASKED, DISPATCH, ANSWERED, TABLE_REPLY].join('\n')
		const reported = [ASKED, DISPATCH, LAUNCHED, HAND_BACK, TABLE_REPLY].join('\n')

		expect(design_stop.is_answered(foreground, {})).toBe(true)
		expect(design_stop.is_answered(reported, {})).toBe(true)
	})

	it('reads a report quoting the launch receipt as an answer, and a refused call as none', () => {
		const quoting = [ASKED, DISPATCH, QUOTING, TABLE_REPLY].join('\n')
		const refused = [ASKED, DISPATCH, REFUSED, TABLE_REPLY].join('\n')

		expect(design_stop.is_answered(quoting, {})).toBe(true)
		expect(design_stop.is_answered(refused, {})).toBe(false)
	})

	it('does not hold for a dispatch with no result yet, or one whose result is a background launch', () => {
		const pending = [ASKED, DISPATCH, TABLE_REPLY].join('\n')
		const launched = [ASKED, DISPATCH, LAUNCHED, TABLE_REPLY].join('\n')

		expect(design_stop.is_answered(pending, {})).toBe(false)
		expect(design_stop.is_answered(launched, {})).toBe(false)
		expect(design_stop.is_consulted(launched, {})).toBe(true)
	})

	it('holds in a launched session, which owes no hand-off', () => {
		const launched = [ASKED, DISPATCH, LAUNCHED, TABLE_REPLY].join('\n')

		expect(design_stop.is_answered(launched, { JOSH_AGENT_ROLE: 'worker' })).toBe(true)
	})
})

const OPERATIONAL_TABLE = '| 案 | 推奨と理由（運用） |\n| --- | --- |\n| A | 推奨 |'

// The stop for a turn that dispatched the unit, which has answered it or not.
function dispatched_reason(message: string, design_returned: boolean): string {
	return stop_rules.stop_outcome(context({ design_returned, message })).reason ?? ''
}

describe('stop_outcome on a decision table before the unit answered', () => {
	it('refuses a new decision table while the dispatched unit has not answered', () => {
		expect(dispatched_reason(TABLE_AB, false)).toContain(design_stop.reason())
	})

	it('does not refuse once the unit answered, an operational table, or a reply with no table', () => {
		expect(dispatched_reason(TABLE_AB, true)).not.toContain(design_stop.reason())
		expect(dispatched_reason(OPERATIONAL_TABLE, false)).not.toContain(design_stop.reason())
		expect(dispatched_reason('done', false)).not.toContain(design_stop.reason())
	})
})

// Past the tail the stop guard reads (`transcript-tail.ts`), so the dispatch and its launch fall off it.
const PAST_TAIL_BYTES = 300_000
const make_directory = temporary_directory()

describe('design_stop.is_consulted with the dispatch off the tail', () => {
	it('finds the call within the prompt reach when the hand-back is on the tail', () => {
		const transcript = path.join(make_directory('design-reach-'), 'transcript.jsonl')
		const padding = assistant_line({ type: 'text', text: 'x'.repeat(PAST_TAIL_BYTES) })
		const lines = [ASKED, DISPATCH, LAUNCHED, padding, HAND_BACK, TABLE_REPLY]

		writeFileSync(transcript, lines.join('\n'))
		const tail = transcript_tail.read_tail(transcript)

		expect(tail).not.toContain('toolu_1"')
		expect(design_stop.is_consulted(tail, {})).toBe(false)
		expect(design_stop.is_consulted(tail, {}, transcript)).toBe(true)
	})
})
