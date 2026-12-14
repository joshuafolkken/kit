import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_headless } from '#scripts/agent/agent-headless'
import { session_language } from '#scripts/josh/session-language'
import { transcript_tail } from '#scripts/time-runtime/transcript-tail'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { write_stop_decision } from './stop-guard'
import { stop_guard_fixture } from './stop-guard-fixture'

const { decide_in } = stop_guard_fixture

const TIMESTAMP = '2026-10-01T00:00:00.000Z'
const LONG_REPLY = 'The gate passed and the pull request is open. '.repeat(20)
const STATUS_PROMPT = 'status?'
const REPLY_CLOSE_REFUSAL = '⛔ reply close'
// One harness line longer than the tail `transcript_tail.read_tail` reads by default.
const HARNESS_BYTES = 300_000

// A `user` line as Claude Code writes it; `fields` adds the harness markers (`isMeta`).
function prompt_line(text: string, fields: Record<string, unknown> = {}): string {
	const line = {
		type: 'user',
		timestamp: TIMESTAMP,
		...fields,
		message: { role: 'user', content: text },
	}

	return JSON.stringify(line)
}

const SKILL_BODY = prompt_line('the expanded skill body', { isMeta: true })
const PERSON_LINE = prompt_line(STATUS_PROMPT)

// joshuafolkken/kit#5328: the person's prompt on the tail reaches the length rule, so asking for
// detail exempts — past a skill body the harness wrote after it.
describe('write_stop_decision — the concise-reply prompt is wired', () => {
	beforeEach(() => {
		// The suite may itself run inside a kit-launched agent, whose mark would stand the rule aside.
		vi.stubEnv(agent_headless.KEY, undefined)
	})

	afterEach(() => {
		Reflect.deleteProperty(process.env, session_language.ENV_KEY)
		vi.unstubAllEnvs()
		vi.restoreAllMocks()
	})

	it('sends back a long reply the prompt did not ask detail for', async () => {
		const written = await decide_in(write_stop_decision, 'en', LONG_REPLY, PERSON_LINE)

		expect(written.join('')).toContain('⛔ concise reply')
	})

	it('lets a closed long reply stop when a slash command asked for the detail', async () => {
		const tail = [prompt_line('/kickoff 詳しく'), SKILL_BODY].join('\n')
		const closed = `${LONG_REPLY}\n\nNext: none\nAgent instructions: none`

		expect(await decide_in(write_stop_decision, 'en', closed, tail)).toEqual([])
	})

	it('lets a long reply stop when no prompt of the person’s is on the tail', async () => {
		expect(await decide_in(write_stop_decision, 'en', LONG_REPLY, SKILL_BODY)).toEqual([])
	})

	// A no-news reply to an automated notice is its two close lines; a plain line is sent back.
	describe('a no-news reply to a task notification', () => {
		const QUIET = 'Agent instructions: none\nNext: wait for the review'
		const PLAIN = 'Nothing new since the last report.'
		const NOTICE = prompt_line('<task-notification>done', { origin: { kind: 'task-notification' } })
		const NOTICE_TAIL = [PERSON_LINE, NOTICE].join('\n')

		it('stops with the two close lines on a turn a task notification opened', async () => {
			expect(await decide_in(write_stop_decision, 'en', QUIET, NOTICE_TAIL)).toEqual([])
		})

		it('sends back a plain line on a turn a task notification opened', async () => {
			const written = await decide_in(write_stop_decision, 'en', PLAIN, NOTICE_TAIL)

			expect(written.join('')).toContain(REPLY_CLOSE_REFUSAL)
		})
	})
})

function capture_stdout(): Array<string> {
	const written: Array<string> = []

	vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
		written.push(String(chunk))

		return true
	})

	return written
}

// A session's first turn writes large harness lines after the prompt, pushing it off the tail: the
// prompt is read past the tail, so a close-less reply is still sent back.
describe('write_stop_decision — a prompt beyond the transcript tail', () => {
	const make_directory = temporary_directory()

	// A transcript whose person's prompt is followed by one harness line longer than the tail.
	function long_transcript(): string {
		const transcript = path.join(make_directory('stop-guard-reach-'), 'session.jsonl')
		const harness = prompt_line('x'.repeat(HARNESS_BYTES), { isMeta: true })

		writeFileSync(transcript, `${[PERSON_LINE, harness].join('\n')}\n`)

		return transcript
	}

	afterEach(() => {
		Reflect.deleteProperty(process.env, session_language.ENV_KEY)
		vi.unstubAllEnvs()
		vi.restoreAllMocks()
	})

	it('sends back a reply with no close', async () => {
		vi.stubEnv(agent_headless.KEY, undefined)
		stop_guard_fixture.quiet_world()
		vi.mocked(transcript_tail.read_tail).mockRestore()
		process.env[session_language.ENV_KEY] = 'en'
		const transcript_path = long_transcript()
		const written = capture_stdout()

		await write_stop_decision(
			JSON.stringify({ transcript_path, last_assistant_message: 'Done.\n\nAll set.' }),
		)

		expect(written.join('')).toContain(REPLY_CLOSE_REFUSAL)
	})
})
