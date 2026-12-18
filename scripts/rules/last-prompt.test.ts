import { codex_transcript_fixture } from '#tools/hooks/codex-transcript-fixture'
import { describe, expect, it } from 'vitest'
import { last_prompt } from './last-prompt'

const TIMESTAMP = '2026-10-01T00:00:00.000Z'

// A `user` line as Claude Code writes it; `fields` adds the harness markers (`isMeta`, `origin`).
function prompt_line(content: unknown, fields: Record<string, unknown> = {}): string {
	const line = { type: 'user', timestamp: TIMESTAMP, ...fields, message: { role: 'user', content } }

	return JSON.stringify(line)
}

const TOOL_RESULT_LINE = prompt_line([
	{ type: 'tool_result', tool_use_id: 'toolu_1', content: '#9' },
])
const ASSISTANT_LINE = JSON.stringify({ type: 'assistant', message: { content: 'see #3' } })
const PASTED_PROMPT = 'explain this log: closed #7'
const NOTIFICATION = 'task-notification'
const SEND_BACK = 'Stop hook feedback:\n⛔ reply-close: close on the next step'
const LATER_TIME = '2026-10-01T00:09:00.000Z'

describe('last_prompt.call_prompt', () => {
	const CALL = JSON.stringify({
		type: 'assistant',
		message: {
			content: [
				{ type: 'text', text: 'x' },
				{ type: 'tool_use', id: 'toolu_9' },
			],
		},
	})

	it('reads the person’s last prompt before the call, not one after it', () => {
		const text = [prompt_line('first'), prompt_line('asked'), CALL, prompt_line('later')].join('\n')

		expect(last_prompt.call_prompt(text, 'toolu_9')).toBe('asked')
	})

	it.each([
		['the call is not on the text', [prompt_line('asked'), ASSISTANT_LINE]],
		['no prompt precedes the call', [TOOL_RESULT_LINE, CALL, prompt_line('later')]],
	])('is undefined when %s', (_name, lines) => {
		expect(last_prompt.call_prompt(lines.join('\n'), 'toolu_9')).toBeUndefined()
	})

	it('is undefined for a missing transcript', () => {
		expect(last_prompt.call_prompt_at('/no/such/session.jsonl', 'toolu_9')).toBeUndefined()
	})
})

describe('last_prompt — native Codex provenance', () => {
	const { line } = codex_transcript_fixture
	const INSTRUCTION = '追跡Issueを起票してください'

	it('reads the first and latest human instruction in native desktop input', () => {
		const first = line('調査して')
		const latest_time = '2026-11-12T10:00:00.000Z'
		const latest = line(INSTRUCTION).replace('2026-11-12T09:57:52.966Z', () => latest_time)
		const tail = [prompt_line('earlier'), first, latest].join('\n')

		expect(last_prompt.person_prompt(first)).toBe('調査して')
		expect(last_prompt.person_prompt([first, latest].join('\n'))).toBe(INSTRUCTION)
		expect(last_prompt.turn_prompt(latest)).toBe(INSTRUCTION)
		expect(last_prompt.pause_start(tail)).toBe(latest_time)
	})

	it.each(['agents_md', 'harness'])('ignores injected %s content', (provenance) => {
		const injected = line('起票してください', 'user', provenance)

		expect(last_prompt.person_prompt(injected)).toBeUndefined()
		expect(last_prompt.person_prompt([line('調査して'), injected].join('\n'))).toBe('調査して')
	})

	it('ignores assistant output and unproven user messages', () => {
		const unproven = JSON.stringify({
			timestamp: TIMESTAMP,
			type: 'response_item',
			payload: {
				type: 'message',
				role: 'user',
				content: [{ type: 'input_text', text: '起票して' }],
			},
		})

		expect(last_prompt.person_prompt(line('起票して', 'assistant'))).toBeUndefined()
		expect(last_prompt.person_prompt(unproven)).toBeUndefined()
	})
})

describe('last_prompt.turn_prompt — what the harness wrote is not the prompt', () => {
	it('preserves a native harness turn after a person asked a question', () => {
		const question = 'What should we do?'
		const { line } = codex_transcript_fixture
		const tail = [line(question), line('Task complete', 'user', 'harness')].join('\n')

		expect(last_prompt.turn_prompt(tail)).toBe('')
		expect(last_prompt.person_prompt(tail)).toBe(question)
	})

	it('reads a prompt written as text blocks', () => {
		const tail = prompt_line([{ type: 'text', text: PASTED_PROMPT }])

		expect(last_prompt.turn_prompt(tail)).toBe(PASTED_PROMPT)
	})

	it('reads the person’s prompt past a meta line such as an expanded skill body', () => {
		const tail = [
			prompt_line(PASTED_PROMPT),
			prompt_line([{ type: 'text', text: 'skill #5' }], { isMeta: true }),
		]

		expect(last_prompt.turn_prompt(tail.join('\n'))).toBe(PASTED_PROMPT)
	})

	// The send-back label is plain text a person can type, so the line ends the earlier turn.
	it('reads nothing for a turn a Stop-hook send-back opened', () => {
		const tail = [prompt_line(PASTED_PROMPT), prompt_line(SEND_BACK)]

		expect(last_prompt.turn_prompt(tail.join('\n'))).toBe('')
	})

	it('reads a prompt whose origin is human', () => {
		const tail = prompt_line(PASTED_PROMPT, { origin: { kind: 'human' } })

		expect(last_prompt.turn_prompt(tail)).toBe(PASTED_PROMPT)
	})

	it('reads nothing for a tail with no prompt on it', () => {
		expect(last_prompt.turn_prompt([ASSISTANT_LINE, 'not json'].join('\n'))).toBe('')
	})
})

// `turn_person_lines` read over the lines: each person line's text and its own time.
function turn_lines(lines: ReadonlyArray<string>): ReadonlyArray<unknown> {
	return last_prompt.turn_person_lines(lines.join('\n'))
}

describe('last_prompt.turn_person_lines — the opener', () => {
	it('reads when the person typed the prompt that opened this turn', () => {
		const tail = [prompt_line(PASTED_PROMPT), ASSISTANT_LINE, TOOL_RESULT_LINE]

		expect(turn_lines(tail)).toEqual([{ text: PASTED_PROMPT, time: TIMESTAMP }])
	})

	// An opener of an unknown origin is a turn boundary: the earlier person line does not stand in.
	it('reads nothing for a turn a prompt line of an unknown origin opened', () => {
		const tail = [prompt_line(PASTED_PROMPT), prompt_line('hi', { origin: { kind: 'channel' } })]

		expect(last_prompt.turn_prompt(tail.join('\n'))).toBe('')
		expect(turn_lines(tail)).toEqual([])
	})

	// A skill body the harness wrote later in the turn does not lose the person's time.
	it('reads the person’s time past a skill body written after it', () => {
		const skill = prompt_line([{ type: 'text', text: 'x' }], {
			isMeta: true,
			timestamp: LATER_TIME,
		})
		const tail = [prompt_line(PASTED_PROMPT), ASSISTANT_LINE, skill]

		expect(turn_lines(tail)).toEqual([{ text: PASTED_PROMPT, time: TIMESTAMP }])
	})

	it('reads no line or time for a turn a Stop-hook send-back opened', () => {
		const send_back = prompt_line(SEND_BACK, { timestamp: LATER_TIME })
		const tail = [prompt_line(PASTED_PROMPT), ASSISTANT_LINE, send_back]

		expect(turn_lines(tail)).toEqual([])
	})
})

describe('last_prompt.turn_person_lines — no person opener', () => {
	it.each([
		[
			'a skill body opened the turn',
			[prompt_line([{ type: 'text', text: 'x' }], { isMeta: true })],
		],
		['no prompt is on the tail', [ASSISTANT_LINE]],
		['the prompt carries no time', [prompt_line(PASTED_PROMPT, { timestamp: undefined })]],
	])('reads nothing when %s', (_name, lines) => {
		expect(turn_lines(lines)).toEqual([])
	})
})

// joshuafolkken/kit#3961: the prompt that opened this turn, and when the current pause began.
describe('last_prompt.turn_prompt and pause_start', () => {
	const LATER = '2026-10-01T00:05:00.000Z'

	it('reads the prompt of a turn a person opened', () => {
		const tail = [prompt_line(PASTED_PROMPT), ASSISTANT_LINE, TOOL_RESULT_LINE]

		expect(last_prompt.turn_prompt(tail.join('\n'))).toBe(PASTED_PROMPT)
	})

	it('reads nothing for a turn a task notification opened', () => {
		const tail = [
			prompt_line(PASTED_PROMPT),
			prompt_line('done', { origin: { kind: NOTIFICATION } }),
		]

		expect(last_prompt.turn_prompt(tail.join('\n'))).toBe('')
	})

	it('starts the pause at the last person prompt, skipping what the harness wrote', () => {
		const tail = [
			prompt_line(PASTED_PROMPT),
			prompt_line('done', { timestamp: LATER, origin: { kind: NOTIFICATION } }),
		]

		expect(last_prompt.pause_start(tail.join('\n'))).toBe(TIMESTAMP)
	})

	it('starts the pause at the tail’s first dated line when no prompt is on it', () => {
		const notice = prompt_line('done', { timestamp: LATER, origin: { kind: NOTIFICATION } })

		expect(last_prompt.pause_start([ASSISTANT_LINE, notice].join('\n'))).toBe(LATER)
	})

	it('starts nothing on a tail with no dated line', () => {
		expect(last_prompt.pause_start(ASSISTANT_LINE)).toBeUndefined()
	})
})

// joshuafolkken/kit#5328: the concise-reply exemption reads what the person asked, past the harness.
describe('last_prompt.person_prompt — the person’s last prompt on the tail', () => {
	it('reads the person’s prompt past a skill body the harness wrote after it', () => {
		const tail = [
			prompt_line(PASTED_PROMPT),
			prompt_line([{ type: 'text', text: 'skill #5' }], { isMeta: true }),
			TOOL_RESULT_LINE,
		]

		expect(last_prompt.person_prompt(tail.join('\n'))).toBe(PASTED_PROMPT)
	})

	it('reads the person’s prompt past a task notification', () => {
		const tail = [
			prompt_line(PASTED_PROMPT),
			prompt_line('done', { origin: { kind: NOTIFICATION } }),
		]

		expect(last_prompt.person_prompt(tail.join('\n'))).toBe(PASTED_PROMPT)
	})

	it('reads nothing on a tail with no prompt of the person’s', () => {
		expect(last_prompt.person_prompt(ASSISTANT_LINE)).toBeUndefined()
	})
})

// #9445: a message sent mid-turn is recorded as an `attachment` line (`queued_command`), not a `user`
// line — the shape read off a real transcript.
const MID_TURN = '並列数を制限できるか？'

function queued_line(prompt: unknown, kind: string): string {
	const attachment = { type: 'queued_command', prompt, origin: { kind } }

	return JSON.stringify({ type: 'attachment', timestamp: TIMESTAMP, attachment })
}

describe('last_prompt.person_prompt — a message sent mid-turn', () => {
	it('reads it as the person’s last prompt', () => {
		const tail = [
			prompt_line(PASTED_PROMPT),
			queued_line([{ type: 'text', text: MID_TURN }], 'human'),
		]

		expect(last_prompt.person_prompt(tail.join('\n'))).toBe(MID_TURN)
	})

	it('reads a string prompt too', () => {
		expect(last_prompt.person_prompt(queued_line(MID_TURN, 'human'))).toBe(MID_TURN)
	})

	it('does not read a queued task notification', () => {
		const tail = [prompt_line(PASTED_PROMPT), queued_line('<task-notification/>', NOTIFICATION)]

		expect(last_prompt.person_prompt(tail.join('\n'))).toBe(PASTED_PROMPT)
	})

	it('opens no turn', () => {
		const tail = [prompt_line(PASTED_PROMPT), queued_line(MID_TURN, 'human')]

		expect(last_prompt.turn_prompt(tail.join('\n'))).toBe(PASTED_PROMPT)
	})
})

function queued_at(prompt: string, origin: object | undefined, timestamp: string): string {
	const attachment = { type: 'queued_command', prompt, ...(origin !== undefined && { origin }) }

	return JSON.stringify({ type: 'attachment', timestamp, attachment })
}

const HUMAN = { kind: 'human' }

describe('last_prompt.turn_person_lines — a message sent mid-turn', () => {
	it('reads the person’s queued line after the opener, with its own time', () => {
		const tail = [
			prompt_line(PASTED_PROMPT),
			ASSISTANT_LINE,
			queued_at(MID_TURN, HUMAN, LATER_TIME),
		]

		expect(turn_lines(tail)).toEqual([
			{ text: PASTED_PROMPT, time: TIMESTAMP },
			{ text: MID_TURN, time: LATER_TIME },
		])
	})

	it.each([
		['peer', { kind: 'peer' }],
		['coordinator', { kind: 'coordinator' }],
		['unclassified', { kind: 'unclassified' }],
		[NOTIFICATION, { kind: NOTIFICATION }],
		['a missing origin', undefined],
	])('reads no queued line of %s', (_name, origin) => {
		const tail = [prompt_line(PASTED_PROMPT), queued_at(MID_TURN, origin, LATER_TIME)]

		expect(turn_lines(tail)).toEqual([{ text: PASTED_PROMPT, time: TIMESTAMP }])
	})
})

describe('last_prompt.turn_person_lines — a mid-turn message and the turn bounds', () => {
	it.each([
		['a task-notification line', prompt_line('done', { origin: { kind: NOTIFICATION } })],
		['a Stop-hook send-back', prompt_line(SEND_BACK)],
	])('reads the person’s queued line in a turn %s opened', (_name, opener) => {
		const tail = [prompt_line(PASTED_PROMPT), opener, queued_at(MID_TURN, HUMAN, LATER_TIME)]

		expect(turn_lines(tail)).toEqual([{ text: MID_TURN, time: LATER_TIME }])
	})

	it('reads no queued line of an earlier turn', () => {
		const tail = [
			queued_at(MID_TURN, HUMAN, TIMESTAMP),
			prompt_line('next', { timestamp: LATER_TIME }),
		]

		expect(turn_lines(tail)).toEqual([{ text: 'next', time: LATER_TIME }])
	})

	it('reads no queued line that reads as a send-back', () => {
		const tail = [prompt_line(PASTED_PROMPT), queued_at(SEND_BACK, HUMAN, LATER_TIME)]

		expect(turn_lines(tail)).toEqual([{ text: PASTED_PROMPT, time: TIMESTAMP }])
	})
})

// The close exemption for a no-news reply holds only on a turn an automated notice opened.
describe('last_prompt.is_notice_turn', () => {
	const NOTICE = prompt_line('done', { origin: { kind: NOTIFICATION } })
	const HAND_BACK = prompt_line('[Subagent hand-back] report', { origin: { kind: 'peer' } })
	const SKILL = prompt_line([{ type: 'text', text: 'skill body' }], { isMeta: true })

	it.each([
		['a task notification', [prompt_line(PASTED_PROMPT), NOTICE]],
		['a subagent hand-back', [prompt_line(PASTED_PROMPT), HAND_BACK, TOOL_RESULT_LINE]],
	])('is true on a turn %s opened', (_name, lines) => {
		expect(last_prompt.is_notice_turn(lines.join('\n'))).toBe(true)
	})

	it.each([
		['a plain prompt', [NOTICE, prompt_line(PASTED_PROMPT)]],
		['a human-origin prompt', [NOTICE, prompt_line(PASTED_PROMPT, { origin: { kind: 'human' } })]],
		['a skill body after the person’s prompt', [prompt_line(PASTED_PROMPT), SKILL]],
		['no prompt at all', [ASSISTANT_LINE]],
	])('is false on %s', (_name, lines) => {
		expect(last_prompt.is_notice_turn(lines.join('\n'))).toBe(false)
	})
})

// A `UserPromptSubmit` payload carries the text alone; a notice is told by its tag.
describe('last_prompt.is_notice_text', () => {
	it.each([
		['a notice’s text', '<task-notification>\n<task-id>b1</task-id>\n</task-notification>'],
		[
			'a hand-back’s text',
			'Another Claude session sent a message:\n<agent-message from="a1">\n[Subagent hand-back] report',
		],
	])('is true for %s', (_name, text) => {
		expect(last_prompt.is_notice_text(text)).toBe(true)
	})

	it.each([
		['the person’s own words', PASTED_PROMPT],
		['a prompt naming the origin kind', `${NOTIFICATION} とは？`],
	])('is false for %s', (_name, text) => {
		expect(last_prompt.is_notice_text(text)).toBe(false)
	})
})

// The delegated-work wait counts only what was launched since the person's last prompt.
describe('last_prompt.since_person', () => {
	const NOTICE = prompt_line('done', { origin: { kind: NOTIFICATION } })

	it('starts at the person’s last prompt, the notices since kept', () => {
		const tail = [ASSISTANT_LINE, prompt_line(PASTED_PROMPT), NOTICE, TOOL_RESULT_LINE]

		expect(last_prompt.since_person(tail.join('\n'))).toBe(tail.slice(1).join('\n'))
	})

	it('starts at a message sent mid-turn', () => {
		const queued = queued_line(MID_TURN, 'human')
		const tail = [prompt_line(PASTED_PROMPT), ASSISTANT_LINE, queued, NOTICE]

		expect(last_prompt.since_person(tail.join('\n'))).toBe([queued, NOTICE].join('\n'))
	})

	it('keeps the whole tail when no prompt of the person’s is on it', () => {
		const tail = [ASSISTANT_LINE, NOTICE].join('\n')

		expect(last_prompt.since_person(tail)).toBe(tail)
	})
})
