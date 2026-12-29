import { parentPort, receiveMessageOnPort, workerData } from 'node:worker_threads'
import { thread_compile_cache } from '#scripts/run/thread-compile-cache'
import { run_board_sound_prepare_load } from './run-board-sound-prepare-load'

// The thread a live board prepares its themes' sounds on (`run-board-sound-prepare-thread.ts`): it
// imports nothing but the compile cache and its load beat before loading its loop
// (`run-board-sound-prepare-loop.ts`) and Node's host for it (`run-board-sound-prepare-host.ts`),
// which renders and writes every theme's first-showing sounds the store lacks, the board's asks first.
// It ends as the board closes it; the board leaving ends it sooner, and an entry it was writing is
// written whole or not at all (`atomic-write.ts`). It tells the board how long its modules took to
// load and the CPU that took, for `run:board --timing`.

thread_compile_cache.enable(workerData)

// The loop's modules loaded, the thread saying it is loading meanwhile (`run-board-sound-prepare-load.ts`).
const [{ run_board_sound_prepare_loop }, { run_board_sound_prepare_host }] =
	await run_board_sound_prepare_load.loaded_beating(
		parentPort ?? undefined,
		async () =>
			await Promise.all([
				import('./run-board-sound-prepare-loop'),
				import('./run-board-sound-prepare-host'),
			]),
	)
const { node_host } = run_board_sound_prepare_host

parentPort?.postMessage({ loaded_ms: performance.now(), cpu_ms: node_host.cpu_ms() })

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
		node_host,
	)
	port.close()
}
