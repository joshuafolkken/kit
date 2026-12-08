import { PROCESS_ALIVE, PROCESS_NONE, PROCESS_UNKNOWN } from '#scripts/run/liveness/run-liveness'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const spawn_sync = vi.hoisted(() => vi.fn())

vi.mock('node:child_process', () => ({ spawnSync: spawn_sync }))

const { lane_process_trace } = await import('./lane-process-trace')

const PATTERN = 'fullrun #17'
const PGREP_FAILED = 3

beforeEach(() => {
	spawn_sync.mockReset()
})

describe('lane_process_trace.trace_of', () => {
	it.each([
		[0, PROCESS_ALIVE],
		[1, PROCESS_NONE],
		[PGREP_FAILED, PROCESS_UNKNOWN],
		// A probe that hit its timeout carries no status.
		[undefined, PROCESS_UNKNOWN],
	])('reads a pgrep exit of %s as %s', (status, expected) => {
		spawn_sync.mockReturnValue({ status })

		expect(lane_process_trace.trace_of(PATTERN)).toBe(expected)
		expect(spawn_sync).toHaveBeenCalledWith('pgrep', ['-f', PATTERN], expect.anything())
	})

	it('refuses by name when pgrep is not installed', () => {
		const error = Object.assign(new Error('spawnSync pgrep ENOENT'), { code: 'ENOENT' })

		spawn_sync.mockReturnValue({ error })

		expect(() => lane_process_trace.trace_of(PATTERN)).toThrow('pgrep')
	})
})
