import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { run_event_stream } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import type { WorkflowHandoff } from '#scripts/run/handoff/run-handoff-args'
import { run_handoff_launch } from '#scripts/run/handoff/run-handoff-launch'
import { PROCESS_ALIVE, PROCESS_NONE, PROCESS_UNKNOWN } from '#scripts/run/run-liveness'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_await } from './lane-await'
import { lane_handed_child } from './lane-handed-child'
import { lane_process_trace } from './lane-process-trace'

// Issue numbers no real run carries, one per worker process, so a parallel run never matches another's.
const ISSUE = `99${String(process.pid)}`
const OTHER = '17'
const LONG_FLAG = 'x'.repeat(20_000)
const READY = 'ready'
const BRIEF = `Fix the launch.\n\nSee #${OTHER} for the background.`

const children: Array<ChildProcess> = []

async function start(...args: ReadonlyArray<string>): Promise<ChildProcess> {
	const script = `console.info('${READY}'); setInterval(() => undefined, 1000)`
	const child = spawn(process.execPath, ['-e', script, '--', ...args], {
		stdio: ['ignore', 'pipe', 'ignore'],
	})

	children.push(child)
	await once(child.stdout, 'data')

	return child
}

async function stop(child: ChildProcess): Promise<void> {
	if (child.exitCode !== null || child.signalCode !== null) return

	const exited = once(child, 'exit')

	child.kill()
	await exited
}

function prompt_for(line: string): string {
	const handoff: WorkflowHandoff = {
		kind: 'workflow',
		keyword: 'fullrun',
		line,
		brief_file: undefined,
	}

	return run_handoff_launch.prompt_of(handoff, BRIEF, '.josh/tmp/x')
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

	it('finds the hand-off command that has not started its child yet', async () => {
		await start('run:handoff', 'fullrun', ISSUE, '--brief-file', 'brief.md')

		expect(lane_handed_child.trace(ISSUE)).toBe(PROCESS_ALIVE)
		expect(lane_handed_child.trace(`${ISSUE}0`)).toBe(PROCESS_NONE)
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
