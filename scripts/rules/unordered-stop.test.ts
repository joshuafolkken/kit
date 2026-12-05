import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { delivered_rules } from './delivered-rules'
import { unasked_filing } from './unasked-filing'
import { unordered_stop } from './unordered-stop'

// 2026-12-05: asked whether the parallel count could be limited, the consultation main line stopped
// four running producers with `TaskStop`. The row refuses a stop the person's last prompt does not order.

const make_directory = temporary_directory('suite')
const WORK_DIRECTORY = make_directory('unordered-stop-')
const INTERACTIVE = hook_context_fixture.of(WORK_DIRECTORY, {})
const LAUNCHED = hook_context_fixture.of(WORK_DIRECTORY, { JOSH_AGENT_ROLE: 'worker' })
const AGENT_ID = 'a1b2c3'
const SHELL_ID = 'b9x8y7'
const TASK_STOP = { name: 'TaskStop', input: { task_id: AGENT_ID } }
const SHELL_STOP = { name: 'TaskStop', input: { task_id: SHELL_ID } }
const QUESTION = '並列数を制限できるか？'
const ORDER = 'producer を止めて'
const NOW_MS = 1_700_000_000_000
const REASON = unordered_stop.ROW.reason
const TIMESTAMP = '2026-12-05T00:00:00.000Z'

function prompt_line(content: string): string {
	return JSON.stringify({ type: 'user', timestamp: TIMESTAMP, message: { role: 'user', content } })
}

// The tool result the harness writes for a launch: its body names the task's id.
function result_line(content: string): string {
	return JSON.stringify({
		type: 'user',
		timestamp: TIMESTAMP,
		message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content }] },
	})
}

const AGENT_LAUNCH = result_line(`Async agent launched successfully.\nagentId: ${AGENT_ID}`)
const SHELL_LAUNCH = result_line(`Command running in background with ID: ${SHELL_ID}`)

// A `TaskStop` payload whose transcript holds a subagent's launch and the person's one prompt.
function stop_payload(name: string, prompt: string): string {
	const transcript = path.join(WORK_DIRECTORY, `${name}.jsonl`)

	writeFileSync(transcript, `${AGENT_LAUNCH}\n${prompt_line(prompt)}\n`)

	return JSON.stringify({
		hook_event_name: 'PreToolUse',
		transcript_path: transcript,
		tool_name: TASK_STOP.name,
		tool_input: TASK_STOP.input,
	})
}

// A run whose transcript is missing, so only the tail is read.
function stands_down(tail: string, call: GuardedCall = SHELL_STOP): boolean {
	const read = { transcript: '', now_ms: 0, is_unit: false, context: INTERACTIVE }

	return unordered_stop.ROW.already_satisfied?.(tail, call, read) === true
}

// A `TaskStop` of the subagent the tail shows launched, the prompt lines after the launch.
function is_stand_down(tail: string, context = INTERACTIVE, is_unit = false): boolean {
	const read = { transcript: '', now_ms: 0, is_unit, context }

	return (
		unordered_stop.ROW.already_satisfied?.(`${AGENT_LAUNCH}\n${tail}`, TASK_STOP, read) === true
	)
}

afterEach(() => {
	vi.restoreAllMocks()
})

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
		['a kill xargs runs', { name: 'Bash', input: { command: 'pgrep -f lane | xargs kill' } }],
		// 18 resumes on Linux but stops a process on macOS, so a signal number is read as a stop.
		['a kill -18', { name: 'Bash', input: { command: 'kill -18 4242' } }],
	])('triggers on %s', (_name, call) => {
		expect(unordered_stop.is_stop_call(call)).toBe(true)
	})

	it.each([
		['a plain shell', { name: 'Bash', input: { command: 'ls -la' } }],
		['a kill -0 liveness probe', { name: 'Bash', input: { command: 'kill -0 4242' } }],
		['a kill -l signal list', { name: 'Bash', input: { command: 'kill -l' } }],
		['a kill -s 0 liveness probe', { name: 'Bash', input: { command: 'kill -s 0 4242' } }],
		['a kill -CONT resume', { name: 'Bash', input: { command: 'kill -CONT 4242' } }],
		['a kill -SIGCONT resume', { name: 'Bash', input: { command: 'kill -SIGCONT 4242' } }],
		['a kill -s CONT resume', { name: 'Bash', input: { command: 'kill -s CONT 4242' } }],
		['a kill -0 xargs runs', { name: 'Bash', input: { command: 'pgrep x | xargs kill -0' } }],
		['an xargs that runs no kill', { name: 'Bash', input: { command: 'ls | xargs wc -l' } }],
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

	it('stands down for a lane child', () => {
		vi.spyOn(lane_child_marker, 'is_child_of').mockReturnValue(true)

		expect(is_stand_down(prompt_line(QUESTION))).toBe(true)
	})
})

// The session stopping a background shell it started for its own check (a served board read with
// `ws:local`) is its own cleanup, not work the person's requests set running.
describe('unordered_stop.ROW.already_satisfied — which task a TaskStop stops', () => {
	it('stands down for a background shell this session started', () => {
		expect(stands_down([SHELL_LAUNCH, prompt_line('サーブしたボードを確かめて')].join('\n'))).toBe(
			true,
		)
	})

	it('stands down for an id the transcript shows no subagent launch for', () => {
		expect(stands_down(prompt_line(QUESTION))).toBe(true)
	})

	it('refuses a subagent the transcript shows launched, under no order', () => {
		expect(stands_down([AGENT_LAUNCH, prompt_line(QUESTION)].join('\n'), TASK_STOP)).toBe(false)
	})

	it('stands down for that subagent when the current prompt orders the stop', () => {
		expect(stands_down([AGENT_LAUNCH, prompt_line(ORDER)].join('\n'), TASK_STOP)).toBe(true)
	})

	// A launch result names no subagent, so its blocks read `agent_id: ''`: an empty id matched against
	// it would read every launch as a subagent's.
	it('stands down for a TaskStop that names no task', () => {
		const tail = [SHELL_LAUNCH, prompt_line(QUESTION)].join('\n')

		expect(stands_down(tail, { name: 'TaskStop', input: {} })).toBe(true)
	})
})

// A run the person ordered is no consultation turn: it stops what it started itself.
describe('unordered_stop.ROW.already_satisfied — a run on the main line', () => {
	const RUN = 'fullrun #12'
	const KILL_PREVIEW = { name: 'Bash', input: { command: 'kill %1' } }

	it('stands down for the run’s own kill under a run command', () => {
		expect(stands_down(prompt_line(RUN), KILL_PREVIEW)).toBe(true)
	})

	it('stands down for a TaskStop of a subagent the run dispatched', () => {
		expect(stands_down([prompt_line(RUN), AGENT_LAUNCH].join('\n'), TASK_STOP)).toBe(true)
	})

	it('still refuses that kill under a question', () => {
		expect(stands_down(prompt_line(QUESTION), KILL_PREVIEW)).toBe(false)
	})

	it('stands down for a resumed backlogrun its carry record names, whatever the prompt', () => {
		vi.spyOn(unasked_filing, 'is_unattended').mockReturnValue(true)

		expect(stands_down(prompt_line('続けて'), KILL_PREVIEW)).toBe(true)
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
