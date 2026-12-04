import { parentPort, receiveMessageOnPort, workerData } from 'node:worker_threads'
import { thread_compile_cache } from '#scripts/run/thread-compile-cache'
import { run_board_sound_prepare_load } from './run-board-sound-prepare-load'

// The thread a live board prepares its themes' sounds on (`run-board-sound-prepare-thread.ts`): it
// imports nothing but the compile cache and its load beat before loading its loop
// (`run-board-sound-prepare-loop.ts`), which renders and writes every theme's first-showing sounds the
// store lacks, the board's asks first.
// It ends as the board closes it; the board leaving ends it sooner, and an entry it was writing is
// written whole or not at all (`atomic-write.ts`). It tells the board how long its modules took to
// load and the CPU that took, for `run:board --timing`.

const MS_PER_MICROSECOND = 0.001

thread_compile_cache.enable(workerData)

// The loop's modules loaded, the thread saying it is loading meanwhile (`run-board-sound-prepare-load.ts`).
const { run_board_sound_prepare_loop } = await run_board_sound_prepare_load.loaded_beating(
	parentPort,
	async () => await import('./run-board-sound-prepare-loop'),
)
const { user, system } = process.threadCpuUsage()

parentPort?.postMessage({
	loaded_ms: performance.now(),
	cpu_ms: (user + system) * MS_PER_MICROSECOND,
})

if (parentPort !== null) {
	const port = parentPort

	await run_board_sound_prepare_loop.run(
		{
			on: (event, listener) => port.on(event, listener),
			postMessage: (value) => {
				port.postMessage(value)
			},
			receive: () => receiveMessageOnPort(port),
		},
		run_board_sound_prepare_loop.setup_of(workerData),
	)
	port.close()
}
