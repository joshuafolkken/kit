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
// The background launch result the harness writes for the dispatch, naming its agent.
const LAUNCHED = JSON.stringify({
	type: 'user',
	timestamp: TIMESTAMP,
	message: {
		role: 'user',
		content: [
			{
				type: 'tool_result',
				tool_use_id: 'toolu_1',
				content: `Async agent launched successfully.\nagentId: ${AGENT_ID} (internal ID)`,
			},
		],
	},
})
const HAND_BACK = user_line(
	`<agent-message from="${AGENT_ID}">\n[Subagent hand-back] recommend A`,
	'peer',
)
const OTHER_NOTICE = user_line(
	'<task-notification>\n<tool-use-id>toolu_9</tool-use-id>\n</task-notification>',
	'task-notification',
)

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

	it('does not count a dispatch from before the person’s next prompt', () => {
		const tail = [ASKED, DISPATCH, user_line('設計: other'), TABLE_REPLY].join('\n')

		expect(design_stop.is_consulted(tail, {})).toBe(false)
	})
})

// The line the harness writes when another Stop rule sends the reply back.
const STOP_FEEDBACK = user_line('Stop hook feedback:\n⛔ another rule: rewrite the reply')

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
