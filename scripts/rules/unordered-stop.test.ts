import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { delivered_rules } from './delivered-rules'
import { unordered_stop } from './unordered-stop'

// 2026-12-05: asked whether the parallel count could be limited, the consultation main line stopped
// four running producers with `TaskStop`. The row refuses a stop the person's last prompt does not order.

const make_directory = temporary_directory('suite')
const WORK_DIRECTORY = make_directory('unordered-stop-')
const INTERACTIVE = hook_context_fixture.of(WORK_DIRECTORY, {})
const LAUNCHED = hook_context_fixture.of(WORK_DIRECTORY, { JOSH_AGENT_ROLE: 'worker' })
const TASK_STOP = { name: 'TaskStop', input: { task_id: 'a1b2c3' } }
const QUESTION = '並列数を制限できるか？'
const ORDER = 'producer を止めて'
const NOW_MS = 1_700_000_000_000
const REASON = unordered_stop.ROW.reason

function prompt_line(content: string): string {
	return JSON.stringify({
		type: 'user',
		timestamp: '2026-12-05T00:00:00.000Z',
		message: { role: 'user', content },
	})
}

// A `TaskStop` payload whose transcript holds the person's one prompt.
function stop_payload(name: string, prompt: string): string {
	const transcript = path.join(WORK_DIRECTORY, `${name}.jsonl`)

	writeFileSync(transcript, `${prompt_line(prompt)}\n`)

	return JSON.stringify({
		hook_event_name: 'PreToolUse',
		transcript_path: transcript,
		tool_name: TASK_STOP.name,
		tool_input: TASK_STOP.input,
	})
}

// A run whose transcript is missing, so only the tail is read.
function is_stand_down(tail: string, context = INTERACTIVE, is_unit = false): boolean {
	const read = { transcript: '', now_ms: 0, is_unit, context }

	return unordered_stop.ROW.already_satisfied?.(tail, TASK_STOP, read) === true
}

describe('unordered_stop.is_ordered — the person orders a stop', () => {
	it.each([
		'止めて',
		'producer を止めてください',
		'全部停止して',
		'中断して、状態を報告して',
		'並列数を減らして。',
		'3 人にして',
		'２並列に減らして',
		'キャンセルしてほしい',
		'stop the producers',
		'Please kill them.',
		'ok. cancel it',
	])('reads "%s" as an order', (prompt) => {
		expect(unordered_stop.is_ordered(prompt)).toBe(true)
	})

	it.each([
		QUESTION,
		'止めて？',
		'止めてもいい？',
		'止めてくれる？',
		'止めないで',
		'なぜ止めないの',
		'producer が多すぎない？',
		'「止めて」と言えば止まる？',
		'`kill` は使える？',
		'stop?',
		"don't stop",
		'can you stop them?',
		'what does stop do',
	])('reads "%s" as no order', (prompt) => {
		expect(unordered_stop.is_ordered(prompt)).toBe(false)
	})
})

describe('unordered_stop.is_stop_call', () => {
	it.each([
		['TaskStop', TASK_STOP],
		['kill', { name: 'Bash', input: { command: 'kill 4242' } }],
		['pkill', { name: 'Bash', input: { command: 'pkill -f vitest' } }],
		['a chained killall', { name: 'Bash', input: { command: 'ls && killall node' } }],
	])('triggers on %s', (_name, call) => {
		expect(unordered_stop.is_stop_call(call)).toBe(true)
	})

	it.each([
		['a plain shell', { name: 'Bash', input: { command: 'ls -la' } }],
		['the word in an argument', { name: 'Bash', input: { command: 'grep -n kill a.ts' } }],
		['an agent launch', { name: 'Agent', input: { prompt: 'stop' } }],
	])('stays silent on %s', (_name, call) => {
		expect(unordered_stop.is_stop_call(call)).toBe(false)
	})
})

describe('unordered_stop.ROW.already_satisfied', () => {
	it('refuses under a question', () => {
		expect(is_stand_down(prompt_line(QUESTION))).toBe(false)
	})

	it('refuses with no prompt of the person’s on the tail', () => {
		expect(is_stand_down('')).toBe(false)
	})

	it('stands down under an order', () => {
		expect(is_stand_down(prompt_line(ORDER))).toBe(true)
	})

	it('reads the last prompt, not an earlier order', () => {
		expect(is_stand_down([prompt_line(ORDER), prompt_line(QUESTION)].join('\n'))).toBe(false)
	})

	it('stands down for a subagent stopping its own children', () => {
		expect(is_stand_down(prompt_line(QUESTION), INTERACTIVE, true)).toBe(true)
	})

	it('stands down for a launched session', () => {
		expect(is_stand_down(prompt_line(QUESTION), LAUNCHED)).toBe(true)
	})
})

describe('delivered_rules.delivery — the unordered-stop row', () => {
	it('refuses a TaskStop under a question, on every occurrence', () => {
		const call = stop_payload('question', QUESTION)

		expect(delivered_rules.delivery(call, NOW_MS, INTERACTIVE)).toBe(REASON)
		expect(delivered_rules.delivery(call, NOW_MS + 1, INTERACTIVE)).toBe(REASON)
	})

	it('lets a TaskStop through under an order', () => {
		expect(
			delivered_rules.delivery(stop_payload('order', ORDER), NOW_MS, INTERACTIVE),
		).toBeUndefined()
	})

	it('names the route: answer, recommend and wait for the order', () => {
		expect(REASON).toContain('your recommendation')
		expect(REASON).toContain('wait for their order')
	})
})
