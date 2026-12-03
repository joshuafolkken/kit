import { enableCompileCache } from 'node:module'
import { parentPort, workerData } from 'node:worker_threads'
import { launch_timing } from '#scripts/lane/launch-timing'

// The live board's worker thread's entry (`run-board-worker-entry.ts`): it imports nothing but the
// timing marks, so it runs before the worker's module graph is loaded — the graph the board's own thread
// already loaded, compiled again in this thread's fresh isolate — then loads that graph and runs the
// worker's rounds (`run-board-gather-loop.ts`). `run:board --timing` reads both marks on the board's
// clock, beside when the board spawned the worker.

const ENTRY_PHASE = 'worker: entry at'
const LOADED_PHASE = 'worker: modules loaded at'

// The board's compile cache, enabled here too: a worker thread does not inherit it from the board
// (`josh-compile-cache.ts`).
function enable_compile_cache(given: unknown): void {
	if (typeof given !== 'object' || given === null || !('compile_cache' in given)) return
	if (typeof given.compile_cache === 'string') enableCompileCache(given.compile_cache)
}

launch_timing.mark_at(ENTRY_PHASE)
enable_compile_cache(workerData)

const { run_board_gather_loop } = await import('./run-board-gather-loop')

launch_timing.mark_at(LOADED_PHASE)

if (parentPort !== null) await run_board_gather_loop.gather_forever(parentPort, workerData)
