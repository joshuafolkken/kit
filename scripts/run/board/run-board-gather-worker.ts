import { parentPort, workerData } from 'node:worker_threads'
import { launch_timing } from '#scripts/lane/launch-timing'
import { thread_compile_cache } from '#scripts/run/thread-compile-cache'

// The live board's worker thread's entry (`run-board-worker-entry.ts`): it imports nothing but the
// timing marks, so it runs before the worker's module graph is loaded — the graph the board's own thread
// already loaded, compiled again in this thread's fresh isolate — then loads that graph and runs the
// worker's rounds (`run-board-gather-loop.ts`). `run:board --timing` reads both marks on the board's
// clock, beside when the board spawned the worker.

const ENTRY_PHASE = 'worker: entry at'
const LOADED_PHASE = 'worker: modules loaded at'

launch_timing.mark_at(ENTRY_PHASE)
thread_compile_cache.enable(workerData)

const { run_board_gather_loop } = await import('./run-board-gather-loop')

launch_timing.mark_at(LOADED_PHASE)

if (parentPort !== null) await run_board_gather_loop.gather_forever(parentPort, workerData)
