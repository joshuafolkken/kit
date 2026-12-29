import { time_transcript_fixture } from '#tools/time/time-transcript-fixture'
import { describe, expect, it } from 'vitest'
import { time_transcript_line, type TranscriptLine } from './time-transcript-line'

const { BRANCH } = time_transcript_fixture
const TIMESTAMP = '2026-10-09T00:00:00.000Z'

function token_lines_of(line: string): ReadonlyArray<string> | undefined {
	return time_transcript_line.parse_line(line)?.blocks[0]?.token_lines
}

describe('time_transcript_line token lines', () => {
	it('keeps the bare verdict token a result printed and drops the prose around it', () => {
		const line = time_transcript_fixture.result_line(1, BRANCH, 'a', 'Relaunched.\n  cut  \n')

		expect(token_lines_of(line)).toEqual(['cut'])
	})

	it('keeps no token from a result the harness wrote back as a failure', () => {
		const line = time_transcript_fixture.error_result_line(1, BRANCH, 'a', 'busy')

		expect(token_lines_of(line)).toEqual([])
	})

	it('keeps at most the bounded number of token lines', () => {
		const body = Array.from({ length: 20 }, () => 'cut').join('\n')
		const line = time_transcript_fixture.result_line(1, BRANCH, 'a', body)

		expect(token_lines_of(line)).toHaveLength(time_transcript_line.TOKEN_LINE_LIMIT)
	})
})

describe('time_transcript_line.guard_from_refusal', () => {
	it('reads the guard off a bare refusal body', () => {
		expect(time_transcript_line.guard_from_refusal('⛔ batching: reissue this')).toBe('batching')
	})

	it('reads the guard behind the label the harness writes in front of a PreToolUse deny', () => {
		const body = 'PreToolUse:Edit hook error: ⛔ implementation-phase cut: take the cut'

		expect(time_transcript_line.guard_from_refusal(body)).toBe('implementation-phase cut')
	})

	it('reads no guard from a hook error that is not a refusal', () => {
		expect(time_transcript_line.guard_from_refusal('PreToolUse:Bash hook error: boom')).toBe('')
	})

	it('reads no guard from a PostToolUse hook error, which fires after the call ran', () => {
		const body = 'PostToolUse:Edit hook error: ⛔ implementation-phase cut: take the cut'

		expect(time_transcript_line.guard_from_refusal(body)).toBe('')
	})
})

function user_turn(content: string): TranscriptLine | undefined {
	const line = JSON.stringify({
		type: 'user',
		timestamp: TIMESTAMP,
		message: { role: 'user', content },
	})

	return time_transcript_line.parse_line(line)
}

function stop_guard_of(content: string): string | undefined {
	return user_turn(content)?.stop_guard
}

describe('time_transcript_line stop guard', () => {
	it('reads the guard off the feedback line a Stop-hook block writes back', () => {
		const content = 'Stop hook feedback:\n⛔ lane background stop: wait for the gate'

		expect(stop_guard_of(content)).toBe('lane background stop')
	})

	it('reads no guard from a prompt that only quotes a refusal', () => {
		expect(stop_guard_of('why did ⛔ batching: fire?')).toBe('')
	})

	it('reads no guard from feedback that is not a refusal', () => {
		expect(stop_guard_of('Stop hook feedback:\nplease continue')).toBe('')
	})

	it('keeps the whole reason, its label stripped, as the stop feedback', () => {
		const turn = user_turn('Stop hook feedback:\n⛔ lane agent stop: wait\n')

		expect(turn?.stop_feedback).toBe('⛔ lane agent stop: wait')
	})
})

function outside_of(record: Record<string, unknown>): boolean | undefined {
	const line = JSON.stringify({ timestamp: TIMESTAMP, ...record })

	return time_transcript_line.parse_line(line)?.is_outside_input
}

// A line from outside the run: what makes a refusal's loss a wait rather than a retry.
describe('time_transcript_line outside input', () => {
	it('reads a person prompt as outside input', () => {
		expect(user_turn('carry on')?.is_outside_input).toBe(true)
	})

	it('reads a background task notice as outside input', () => {
		const content = '<task-notification>\n<task-id>b1</task-id>\n</task-notification>'

		expect(outside_of({ type: 'queue-operation', content })).toBe(true)
	})

	it.each([
		[
			'a Stop-hook feedback',
			{ type: 'user', message: { content: 'Stop hook feedback:\n⛔ x: y' } },
		],
		['a harness reminder', { type: 'user', isMeta: true, message: { content: 'reminder' } }],
		["a subagent's brief", { type: 'user', isSidechain: true, message: { content: 'brief' } }],
		[
			'a tool result',
			{ type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] } },
		],
		['an assistant line', { type: 'assistant', message: { content: 'text' } }],
	])('reads %s as the run’s own', (_label, record) => {
		expect(outside_of(record)).toBe(false)
	})
})

describe('time_transcript_line request fields', () => {
	it('reads the request id and effort an assistant line carries', () => {
		const line = JSON.stringify({
			type: 'assistant',
			timestamp: time_transcript_fixture.at(1),
			requestId: 'req-1',
			effort: 'medium',
			message: { id: 'msg-1', content: [] },
		})

		expect(time_transcript_line.parse_line(line)).toMatchObject({
			request_id: 'req-1',
			effort: 'medium',
		})
	})

	it('reads both as empty on a line without them', () => {
		const line = time_transcript_fixture.result_line(1, BRANCH, 'a', 'ok')

		expect(time_transcript_line.parse_line(line)).toMatchObject({ request_id: '', effort: '' })
	})
})

describe('time_transcript_line null fields', () => {
	it.each(['"message":null', '"message":{"id":null,"content":null}'])(
		'reads %s as a line without blocks',
		(message) => {
			const line = `{"type":"user","timestamp":"${TIMESTAMP}",${message}}`

			expect(time_transcript_line.parse_line(line)).toMatchObject({ message_id: '', blocks: [] })
		},
	)

	it('drops a line whose timestamp is null', () => {
		expect(time_transcript_line.parse_line('{"type":"user","timestamp":null}')).toBeUndefined()
	})
})

describe('time_transcript_line.parse_text', () => {
	it('reads every parseable line of a transcript and drops the rest', () => {
		const text = [time_transcript_fixture.result_line(1, BRANCH, 'a', 'ok'), 'not json', ''].join(
			'\n',
		)

		expect(time_transcript_line.parse_text(text)).toHaveLength(1)
	})
})
