import { parentPort, workerData } from 'node:worker_threads'
import { thread_compile_cache } from '#scripts/run/thread-compile-cache'

// The thread a live board prepares its themes' sounds on (`run-board-sound-prepare-thread.ts`): it
// imports nothing but the compile cache before loading its loop (`run-board-sound-prepare-loop.ts`),
// which renders and writes every theme's first-showing sounds the store lacks, the board's asks first.
// It ends once every theme is done; the board leaving ends it sooner, and an entry it was writing is
// written whole or not at all (`atomic-write.ts`).

thread_compile_cache.enable(workerData)

const { run_board_sound_prepare_loop } = await import('./run-board-sound-prepare-loop')
const setup = run_board_sound_prepare_loop.setup_of(workerData)

if (parentPort !== null && setup !== undefined) {
	await run_board_sound_prepare_loop.run(parentPort, setup)
	parentPort.close()
}
