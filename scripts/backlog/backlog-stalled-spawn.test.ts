import { existsSync } from 'node:fs'
import path from 'node:path'
import { git_common_directory } from '#scripts/git/git-common-directory'
import { error_text } from '#scripts/lib/error-message'
import { MS_PER_SECOND } from '#scripts/lib/timeouts'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backlog_stalled_spawn, type SpawnPorts } from './backlog-stalled-spawn'

// joshuafolkken/kit#10050: the Stop hook starts the stall check detached, at most once per interval.

const NOW_MS = 1_700_000_000_000
const CWD = '/lane'
const make_directory = temporary_directory()

// The stamp's path under the common git directory the current mock answers.
function stamp_file(): string {
	const common = git_common_directory.repository() ?? ''

	return path.join(common, git_common_directory.STATE_DIRECTORY, 'stall-check.stamp')
}

function ports_at(now_ms: number, start = vi.fn<(cwd: string) => void>()): SpawnPorts {
	return { now_ms: () => now_ms, start }
}

// A branch that threw would be swallowed into the same "no start", so each case also checks nothing was.
function expect_nothing_swallowed(): void {
	expect(error_text.trace_swallowed).not.toHaveBeenCalled()
}

beforeEach(() => {
	vi.spyOn(git_common_directory, 'repository').mockReturnValue(make_directory('stall-spawn-'))
	vi.spyOn(error_text, 'trace_swallowed').mockReturnValue(undefined)
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('start_stall_check', () => {
	it('starts the check and writes the stamp when none was written yet', () => {
		const ports = ports_at(NOW_MS)

		backlog_stalled_spawn.start_stall_check({ cwd: CWD, ports })

		expect(ports.start).toHaveBeenCalledWith(CWD)
		expect(existsSync(stamp_file())).toBe(true)
	})

	it('starts nothing again within the interval', () => {
		backlog_stalled_spawn.start_stall_check({ cwd: CWD, ports: ports_at(NOW_MS) })
		const again = ports_at(NOW_MS)

		backlog_stalled_spawn.start_stall_check({ cwd: CWD, ports: again })

		expect(again.start).not.toHaveBeenCalled()
		expect_nothing_swallowed()
	})

	it('starts again once the interval has passed', () => {
		backlog_stalled_spawn.start_stall_check({ cwd: CWD, ports: ports_at(NOW_MS) })
		// A second past the interval: the stamp's mtime carries sub-millisecond digits `Date.now()` drops.
		const later = ports_at(Date.now() + backlog_stalled_spawn.INTERVAL_MS + MS_PER_SECOND)

		backlog_stalled_spawn.start_stall_check({ cwd: CWD, ports: later })

		expect(later.start).toHaveBeenCalledOnce()
	})

	it('swallows a start that throws', () => {
		const start = vi.fn<(cwd: string) => void>().mockImplementation(() => {
			throw new Error('spawn failed')
		})

		expect(() => {
			backlog_stalled_spawn.start_stall_check({ cwd: CWD, ports: ports_at(NOW_MS, start) })
		}).not.toThrow()
		expect(error_text.trace_swallowed).toHaveBeenCalledOnce()
	})
})

describe('start_stall_check — outside a repository', () => {
	it('starts nothing', () => {
		vi.mocked(git_common_directory.repository).mockReturnValue(undefined)
		const ports = ports_at(NOW_MS)

		backlog_stalled_spawn.start_stall_check({ cwd: CWD, ports })

		expect(ports.start).not.toHaveBeenCalled()
		expect_nothing_swallowed()
	})
})

describe('start_stall_check — the real start', () => {
	// The real start: a spawn that fails (here, a missing cwd) emits `error` on the next tick, which would
	// crash the hook as an uncaught exception without its listener.
	it('drops the error a real start that cannot spawn emits', async () => {
		const missing = path.join(make_directory('stall-cwd-'), 'missing')

		backlog_stalled_spawn.start_stall_check({ cwd: missing })
		await new Promise<void>((resolve) => {
			setImmediate(resolve)
		})

		expect(existsSync(stamp_file())).toBe(true)
		expect_nothing_swallowed()
	})
})
