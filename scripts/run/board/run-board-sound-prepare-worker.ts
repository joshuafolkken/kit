import { parentPort, receiveMessageOnPort, workerData } from 'node:worker_threads'
import { thread_compile_cache } from '#scripts/run/thread-compile-cache'

// The thread a live board prepares its themes' sounds on (`run-board-sound-prepare-thread.ts`): it
// imports nothing but the compile cache before loading its loop (`run-board-sound-prepare-loop.ts`),
// which renders and writes every theme's first-showing sounds the store lacks, the board's asks first.
// It ends as the board closes it; the board leaving ends it sooner, and an entry it was writing is
// written whole or not at all (`atomic-write.ts`). It tells the board how long its modules took to
// load and the CPU that took, for `run:board --timing`.

const MS_PER_MICROSECOND = 0.001
// How often the thread says it is loading while its modules load: a new build loads them uncached, for
// seconds, and the board takes a thread silent past `SILENCE_MS` for hung
// (`run-board-sound-prepare-book.ts`). It is not the thread's first message (`listened`).
const LOAD_BEAT_MS = 1000

thread_compile_cache.enable(workerData)

const beat = setInterval(() => {
	parentPort?.postMessage({ loading: true })
}, LOAD_BEAT_MS)
const loaded = await import('./run-board-sound-prepare-loop')

clearInterval(beat)
const { run_board_sound_prepare_loop } = loaded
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
