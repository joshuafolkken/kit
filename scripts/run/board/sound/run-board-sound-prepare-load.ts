// The sound preparer thread's modules loaded with a beat (`run-board-sound-prepare-worker.ts`): a new
// build loads them uncached, for seconds, and the board takes a thread silent past `SILENCE_MS` for
// hung (`run-board-sound-prepare-book.ts`), so the thread says it is loading every `LOAD_BEAT_MS` until
// they are in. The beat is not the thread's first message (`run-board-sound-prepare-thread.ts` →
// `listened`). It imports nothing, so the thread loads it before anything heavy.

const LOAD_BEAT_MS = 1000

// Where the beat goes: the thread's port to the board, none outside a thread.
interface BeatPort {
	postMessage: (value: unknown) => void
}

// What `load` gives, `port` told the thread is loading every `every_ms` until it settles.
async function loaded_beating<T>(
	port: BeatPort | undefined,
	load: () => Promise<T>,
	every_ms = LOAD_BEAT_MS,
): Promise<T> {
	const beat = setInterval(() => {
		port?.postMessage({ loading: true })
	}, every_ms)
	const loaded = await load()

	clearInterval(beat)

	return loaded
}

const run_board_sound_prepare_load = { LOAD_BEAT_MS, loaded_beating }

export { run_board_sound_prepare_load }
