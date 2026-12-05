import { setImmediate } from 'node:timers/promises'
import type { LoopHost } from './run-board-sound-prepare-loop'

// The sound preparer's loop on a Node thread (`run-board-sound-prepare-worker.ts`): what it reads of
// the thread (`run-board-sound-prepare-loop.ts` → `LoopHost`) read off Node. A browser's worker has its
// own (`run-board-web-sound-worker.ts`).

const MS_PER_MICROSECOND = 0.001

// The thread's CPU time so far, user and system.
function cpu_ms(): number {
	const { user, system } = process.threadCpuUsage()

	return (user + system) * MS_PER_MICROSECOND
}

// A turn of the thread's event loop: the messages waiting are read before the next job.
async function turn(): Promise<void> {
	await setImmediate()
}

const node_host: LoopHost = { turn, cpu_ms }

const run_board_sound_prepare_host = { node_host }

export { run_board_sound_prepare_host }
