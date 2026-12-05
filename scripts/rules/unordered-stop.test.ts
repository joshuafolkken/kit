import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { agent_headless } from '#scripts/agent/agent-headless'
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

// Claude Code's compaction summary: a `user` line with no `isMeta` and no `origin`.
const COMPACT_SUMMARY = JSON.stringify({
	type: 'user',
	isCompactSummary: true,
	isVisibleInTranscriptOnly: true,
	timestamp: TIMESTAMP,
	message: {
		role: 'user',
		content: 'This session is being continued from a previous conversation.',
	},
})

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

function shell(command: string): GuardedCall {
	return { name: 'Bash', input: { command } }
}

describe('unordered_stop.is_stop_call', () => {
	it('triggers on TaskStop and stays silent on an agent launch', () => {
		expect(unordered_stop.is_stop_call(TASK_STOP)).toBe(true)
		expect(unordered_stop.is_stop_call({ name: 'Agent', input: { prompt: 'stop' } })).toBe(false)
	})

	it.each([
		'kill 4242',
		'pkill -f vitest',
		'ls && killall node',
		// 18 resumes on Linux but stops a process on macOS, so a signal number is read as a stop.
		'kill -18 4242',
	])('triggers on `%s`', (command) => {
		expect(unordered_stop.is_stop_call(shell(command))).toBe(true)
	})

	it.each([
		'ls -la',
		'kill -0 4242',
		'kill -l',
		'kill -s 0 4242',
		'kill -CONT 4242',
		'kill -SIGCONT 4242',
		'kill -s CONT 4242',
		'grep -n kill a.ts',
	])('stays silent on `%s`', (command) => {
		expect(unordered_stop.is_stop_call(shell(command))).toBe(false)
	})
})

// Any kill word among `xargs`' arguments is a stop, its options not parsed; the signal is read after it.
describe('unordered_stop.is_stop_call — under xargs', () => {
	it.each([
		'xargs kill',
		'xargs -n1 kill',
		'xargs -n 1 kill',
		'xargs -rn 1 kill',
		'xargs --max-procs 4 kill',
		'xargs -I {} kill {}',
		'xargs -- kill',
		// The stated over-refusal: a kill word `xargs` passes to another program reads as a stop.
		'xargs grep kill',
	])('triggers on `pgrep x | %s`', (command) => {
		expect(unordered_stop.is_stop_call(shell(`pgrep x | ${command}`))).toBe(true)
	})

	it.each(['xargs kill -0', 'xargs -I{} kill -0 {}', 'xargs wc -l'])(
		'stays silent on `pgrep x | %s`',
		(command) => {
			expect(unordered_stop.is_stop_call(shell(`pgrep x | ${command}`))).toBe(false)
		},
	)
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
const RUN = 'fullrun #12'
const KILL_PREVIEW = shell('kill %1')

describe('unordered_stop.ROW.already_satisfied — a run on the main line', () => {
	it('stands down for the run’s own kill under a run command', () => {
		expect(stands_down(prompt_line(RUN), KILL_PREVIEW)).toBe(true)
	})

	it('stands down for a TaskStop of a subagent the run dispatched', () => {
		expect(stands_down([prompt_line(RUN), AGENT_LAUNCH].join('\n'), TASK_STOP)).toBe(true)
	})

	it('still refuses that kill under a question', () => {
		expect(stands_down(prompt_line(QUESTION), KILL_PREVIEW)).toBe(false)
	})

	it('refuses under a question that names a run mid-sentence', () => {
		expect(stands_down(prompt_line('この fullrun の preview は残る？'), KILL_PREVIEW)).toBe(false)
	})

	it('stands down for a resumed backlogrun its carry record names, whatever the prompt', () => {
		vi.spyOn(unasked_filing, 'is_unattended').mockReturnValue(true)

		expect(stands_down(prompt_line('続けて'), KILL_PREVIEW)).toBe(true)
	})
})

// A compaction summary is no prompt of the person's, and an unattended session is read by the filing
// rule's own check, unstubbed.
describe('unordered_stop.ROW.already_satisfied — compaction and an unattended session', () => {
	it('stands down for the run’s own kill after the session compacted', () => {
		expect(stands_down([prompt_line(RUN), COMPACT_SUMMARY].join('\n'), KILL_PREVIEW)).toBe(true)
	})

	it('still refuses a subagent’s TaskStop under a question after the session compacted', () => {
		const tail = [AGENT_LAUNCH, prompt_line(QUESTION), COMPACT_SUMMARY].join('\n')

		expect(stands_down(tail, TASK_STOP)).toBe(false)
	})

	it('stands down for a headless session through the filing rule’s own unattended check', () => {
		const context = hook_context_fixture.of(WORK_DIRECTORY, agent_headless.environment())
		const read = { transcript: '', now_ms: 0, is_unit: false, context }
		const satisfied = unordered_stop.ROW.already_satisfied?.(
			prompt_line(QUESTION),
			KILL_PREVIEW,
			read,
		)

		expect(satisfied).toBe(true)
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
