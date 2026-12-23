import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import path from 'node:path'
import { git_common_directory } from '#scripts/git/git-common-directory'
import { atomic_write } from '#scripts/lib/atomic-write'
import { error_text } from '#scripts/lib/error-message'
import { MS_PER_SECOND } from '#scripts/lib/timeouts'

// The stall check off the Stop hook's path (joshuafolkken/kit#10050). Its costly read, `josh backlog:next`,
// took 11-12s on every stop that missed the 60s shared cache, and the parent and every lane stop against
// the same carry record, so about one stop in three waited on it and some reached the 20s hook timeout.
// The stop now starts the check in a detached process and returns; the check's own cheap-first gates and
// once-per-episode marker run unchanged inside it.
//
// **At most one start per interval for the whole repository.** The stamp sits in the common git directory,
// so the parent and its lanes share it — a stall seen from any of them is the same run's — and checks
// started on stops close together do not each pay the uncached read before the first one fills the cache.

const STAMP_FILE = 'stall-check.stamp'
// The `backlog:next` shared cache's lifetime: a start sooner would only replay it.
const INTERVAL_SECONDS = 60
const INTERVAL_MS = INTERVAL_SECONDS * MS_PER_SECOND
const PNPM = 'pnpm'
const CHECK_ARGV = ['josh', 'stop:stall-check']

interface SpawnPorts {
	now_ms: () => number
	start: (cwd: string) => void
}

function stamp_path(cwd: string): string | undefined {
	const common = git_common_directory.repository(cwd)

	return common === undefined
		? undefined
		: path.join(common, git_common_directory.STATE_DIRECTORY, STAMP_FILE)
}

function is_due(stamp: string, now_ms: number): boolean {
	try {
		return now_ms - statSync(stamp).mtimeMs >= INTERVAL_MS
	} catch {
		return true
	}
}

function ignore_spawn_error(): void {
	/* a check that could not start is a missed report, never a held stop */
}

// Detached with no descriptor shared, so the hook exits without waiting on it and nothing the check
// prints reaches the stdout the harness parses for the stop decision.
function start_default(cwd: string): void {
	const child = spawn(PNPM, CHECK_ARGV, { cwd, detached: true, stdio: 'ignore' })

	child.on('error', ignore_spawn_error)
	child.unref()
}

const DEFAULT_PORTS: SpawnPorts = { now_ms: Date.now, start: start_default }

function start_if_due(cwd: string, ports: SpawnPorts): void {
	const stamp = stamp_path(cwd)

	if (stamp === undefined || !is_due(stamp, ports.now_ms())) return

	atomic_write.replace_file(stamp, new Date(ports.now_ms()).toISOString())
	ports.start(cwd)
}

// Where the stamp is keyed and the check started, and the ports it does so through; each defaults to the
// real one.
interface StartPlace {
	cwd?: string
	ports?: SpawnPorts
}

// Best-effort, like the check it starts: an unwritable stamp or a failed start is dropped.
function start_stall_check({ cwd = process.cwd(), ports = DEFAULT_PORTS }: StartPlace = {}): void {
	try {
		start_if_due(cwd, ports)
	} catch (error) {
		// The stall check only reports, so a start that failed changes nothing about the stop.
		error_text.trace_swallowed('backlog_stalled_spawn.start_stall_check', error)
	}
}

const backlog_stalled_spawn = { INTERVAL_MS, start_stall_check }

export { backlog_stalled_spawn }
export type { SpawnPorts }
