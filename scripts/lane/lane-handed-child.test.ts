import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { run_event_stream } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import type { WorkflowHandoff } from '#scripts/run/handoff/run-handoff-args'
import { run_handoff_launch } from '#scripts/run/handoff/run-handoff-launch'
import { PROCESS_ALIVE, PROCESS_NONE, PROCESS_UNKNOWN } from '#scripts/run/liveness/run-liveness'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_await } from './lane-await'
import { lane_child_invocation } from './lane-child-invocation'
import { lane_handed_child, type HandedRun } from './lane-handed-child'
import { lane_process_table } from './lane-process-table'
import { lane_process_trace } from './lane-process-trace'

const START_MARGIN_MS = 2000

// Issue numbers no real run carries, one per worker process, so a parallel run never matches another's.
const ISSUE = `99${String(process.pid)}`
const OTHER = '17'
const LONG_FLAG = 'x'.repeat(20_000)
const READY = 'ready'
const BRIEF = `Fix the launch.\n\nSee #${OTHER} for the background.`

const BRIEF_FLAG = ['--brief-file', 'brief.md']
const SCRIPT = `console.info('${READY}'); setInterval(() => undefined, 1000)`

const create_directory = temporary_directory()
const children: Array<ChildProcess> = []

async function start_node(...args: ReadonlyArray<string>): Promise<ChildProcess> {
	const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'ignore'] })

	children.push(child)
	await once(child.stdout, 'data')

	return child
}

async function start(...args: ReadonlyArray<string>): Promise<ChildProcess> {
	return await start_node('-e', SCRIPT, '--', ...args)
}

async function start_command(name: string, ...args: ReadonlyArray<string>): Promise<void> {
	const script = path.join(create_directory('josh-handed-child-'), name)

	writeFileSync(script, SCRIPT)
	await start_node('--no-warnings', script, 'run:handoff', 'fullrun', ...args)
}

async function stop(child: ChildProcess): Promise<void> {
	if (child.exitCode !== null || child.signalCode !== null) return

	const exited = once(child, 'exit')

	child.kill()
	await exited
}

function prompt_for(line: string, brief = BRIEF): string {
	const handoff: WorkflowHandoff = {
		kind: 'workflow',
		keyword: 'fullrun',
		line,
		brief_file: undefined,
	}

	return run_handoff_launch.prompt_of(handoff, brief, '.josh/tmp/x')
}

beforeEach(() => {
	vi.spyOn(run_event_stream_emit, 'emit').mockReset().mockResolvedValue()
})

afterEach(async () => {
	vi.restoreAllMocks()
	await Promise.all(children.splice(0).map(async (child) => await stop(child)))
})

// joshuafolkken/kit#9230: the prompt ends with the brief, which the dispatched child's search misses.
describe('lane_handed_child.trace — a real process', () => {
	it('finds the handed-off child the dispatched-child search misses, until it ends', async () => {
		const child = await start(LONG_FLAG, prompt_for(`fullrun #${ISSUE}`))

		expect(lane_await.process_trace_default(ISSUE)).toBe(PROCESS_NONE)
		expect(lane_handed_child.trace(ISSUE)).toBe(PROCESS_ALIVE)

		await stop(child)

		expect(lane_handed_child.trace(ISSUE)).toBe(PROCESS_NONE)
	})

	it('finds a line with more words, and no issue the brief or a longer number names', async () => {
		await start(prompt_for(`halfrun #${ISSUE}0 merge`))

		expect(lane_handed_child.trace(`${ISSUE}0`)).toBe(PROCESS_ALIVE)
		expect(lane_handed_child.trace(ISSUE)).toBe(PROCESS_NONE)
		expect(lane_handed_child.trace(OTHER)).toBe(PROCESS_NONE)
	})

	it('finds only the first issue of a line, the one the hand-off claims', async () => {
		await start(prompt_for(`fullrun owner/repo#${OTHER} #${ISSUE} #${ISSUE}0`))

		expect(lane_handed_child.trace(ISSUE)).toBe(PROCESS_ALIVE)
		expect(lane_handed_child.trace(`${ISSUE}0`)).toBe(PROCESS_NONE)
	})
})

// joshuafolkken/kit#9238: a relaunched child's prompt is the dispatched-child search's to find.
describe('lane_await.process_trace_default — a relaunched child', () => {
	it.each([
		['a cut', lane_child_invocation.resume_invocation],
		['a ship stop', lane_child_invocation.ship_stop_invocation],
	])(
		'finds the child relaunched after %s, which the handed-off search misses',
		async (_, build) => {
			await start(build(ISSUE))

			expect(lane_await.process_trace_default(ISSUE)).toBe(PROCESS_ALIVE)
			expect(lane_handed_child.trace(ISSUE)).toBe(PROCESS_NONE)
		},
	)
})

// The hand-off command runs inside the josh script's own process, before it starts its child.
describe('lane_handed_child.trace — the hand-off command', () => {
	it.each([
		['josh-ready.ts', [ISSUE, `${ISSUE}0`, ...BRIEF_FLAG]],
		['josh.js', [...BRIEF_FLAG, `#${ISSUE}`, `#${ISSUE}0`]],
	])('finds only the first issue of a command %s runs', async (name, args) => {
		await start_command(name, ...args)

		expect(lane_handed_child.trace(ISSUE)).toBe(PROCESS_ALIVE)
		expect(lane_handed_child.trace(`${ISSUE}0`)).toBe(PROCESS_NONE)
	})

	it('does not find a command that another child’s brief quotes', async () => {
		await start(prompt_for(`fullrun #${ISSUE}0`, `node josh.js run:handoff fullrun ${ISSUE} now`))

		expect(lane_handed_child.trace(`${ISSUE}0`)).toBe(PROCESS_ALIVE)
		expect(lane_handed_child.trace(ISSUE)).toBe(PROCESS_NONE)
	})
})

// joshuafolkken/kit#9263: the board reads the child off its `ps` snapshot, which escapes line feeds.
async function handed_run(issue: string): Promise<HandedRun | undefined> {
	return lane_handed_child.run_in((await lane_process_table.read_table()) ?? [], issue)
}

async function keyword_of(issue: string): Promise<string | undefined> {
	const run = await handed_run(issue)

	return run?.keyword
}

describe('lane_handed_child.run_in — a real process table', () => {
	it('reads when the child’s process started', async () => {
		const before_ms = Date.now()

		await start(LONG_FLAG, prompt_for(`fullrun #${ISSUE}`))
		const run = await handed_run(ISSUE)

		// `ps` prints whole seconds.
		expect(run?.started_ms).toBeGreaterThan(before_ms - START_MARGIN_MS)
		expect(run?.started_ms).toBeLessThanOrEqual(Date.now() + START_MARGIN_MS)
	})

	it('reads the keyword of the child’s multi-line prompt until it ends', async () => {
		const child = await start(LONG_FLAG, prompt_for(`halfrun #${ISSUE} merge`))

		expect(await keyword_of(ISSUE)).toBe('halfrun')
		expect(await keyword_of(`${ISSUE}0`)).toBeUndefined()
		expect(await keyword_of(OTHER)).toBeUndefined()

		await stop(child)

		expect(await keyword_of(ISSUE)).toBeUndefined()
	})

	it('reads the keyword of the hand-off command opening the lane', async () => {
		await start_command('josh.js', ...BRIEF_FLAG, `#${ISSUE}`)

		expect(await keyword_of(ISSUE)).toBe('fullrun')
	})

	it('does not read a command that another child’s brief quotes', async () => {
		await start(prompt_for(`fullrun #${ISSUE}0`, `node josh.js run:handoff fullrun ${ISSUE} now`))

		expect(await keyword_of(`${ISSUE}0`)).toBe('fullrun')
		expect(await keyword_of(ISSUE)).toBeUndefined()
	})
})

describe('lane_handed_child.refusal', () => {
	it.each([
		[PROCESS_ALIVE, 'its handed-off run is starting or running'],
		[PROCESS_UNKNOWN, 'whether its handed-off run is alive could not be read'],
	] as const)(
		'keeps the reason of a trace of %s on the run event stream',
		async (found, reason) => {
			vi.spyOn(lane_process_trace, 'trace_of').mockReturnValue(found)

			expect(await lane_handed_child.refusal(OTHER)).toBe(reason)
			expect(run_event_stream_emit.emit).toHaveBeenCalledWith(
				run_event_stream.EVENT_KIND.NOTE,
				`#${OTHER} not launched: ${reason}`,
			)
		},
	)

	it('answers nothing and writes nothing when no handed-off child is alive', async () => {
		vi.spyOn(lane_process_trace, 'trace_of').mockReturnValue(PROCESS_NONE)

		expect(await lane_handed_child.refusal(OTHER)).toBeUndefined()
		expect(run_event_stream_emit.emit).not.toHaveBeenCalled()
	})
})
