import { agent_headless } from '#scripts/agent/agent-headless'
import { session_language } from '#scripts/josh/session-language'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { reply_close } from '#scripts/rules/reply-close'
import { run_headless } from '#scripts/run/headless/run-headless'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { write_stop_decision } from './stop-guard'
import { stop_guard_fixture } from './stop-guard-fixture'

// joshuafolkken/kit#10037: the wait refusal is sent once per person prompt — a later notice turn of the
// same delegation is no longer refused.
const TIMESTAMP = '2026-10-01T00:00:00.000Z'
const LAUNCH_TEXT = 'Async agent launched successfully.\nagentId: a1b2c3d4e5f6a7b8 (internal ID)'
const REPEAT = 5
const REPLY = `${'ゲートは通り、プルリクエストを開きました。'.repeat(REPEAT)}\n\n次の一手: 完了報告を待つ`

function user_line(content: unknown, extra: Record<string, unknown> = {}): string {
	return JSON.stringify({
		type: 'user',
		timestamp: TIMESTAMP,
		...extra,
		message: { role: 'user', content },
	})
}

const PERSON = user_line('status?')
const LAUNCH = user_line([
	{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: LAUNCH_TEXT }] },
])
const SEND_BACK = user_line(`Stop hook feedback:\n${reply_close.WAITING_OPENING}. Reply shown`, {
	isMeta: true,
})
const NOTICE = user_line('<task-notification>other', { origin: { kind: 'task-notification' } })

async function decide(tail: string): Promise<string> {
	const written: Array<string> = []

	stop_guard_fixture.quiet_world(tail)
	vi.spyOn(run_headless, 'is_headless').mockReturnValue(false)
	vi.spyOn(agent_headless, 'is_headless').mockReturnValue(false)
	vi.spyOn(lane_child_marker, 'is_child_of').mockReturnValue(false)
	vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
		written.push(String(chunk))

		return true
	})
	await write_stop_decision(
		JSON.stringify({
			transcript_path: stop_guard_fixture.UNREAD_TRANSCRIPT,
			last_assistant_message: REPLY,
		}),
	)

	return written.join('')
}

afterEach(() => {
	Reflect.deleteProperty(process.env, session_language.ENV_KEY)
	vi.restoreAllMocks()
})

describe('stop guard — one wait refusal per person prompt', () => {
	it('refuses on the first notice turn while a delegated report is out', async () => {
		const output = await decide([PERSON, LAUNCH, NOTICE].join('\n'))

		expect(output).toContain(reply_close.WAITING_OPENING)
	})

	it('does not refuse again once a wait refusal follows the prompt (ac-2103168f)', async () => {
		const output = await decide([PERSON, LAUNCH, 'not json', SEND_BACK, NOTICE].join('\n'))

		expect(output).toBe('')
	})

	it('refuses again after a new person prompt follows the send-back (ac-2103168f)', async () => {
		const output = await decide([PERSON, SEND_BACK, PERSON, LAUNCH, NOTICE].join('\n'))

		expect(output).toContain(reply_close.WAITING_OPENING)
	})

	it('still refuses when a line only quotes the refusal (ac-2103168f)', async () => {
		const quote = user_line([
			{
				type: 'tool_result',
				tool_use_id: 't2',
				content: [{ type: 'text', text: `see: ${reply_close.WAITING_OPENING}` }],
			},
		])
		const output = await decide([PERSON, LAUNCH, quote, NOTICE].join('\n'))

		expect(output).toContain(reply_close.WAITING_OPENING)
	})
})
