import { getCompileCacheDir } from 'node:module'
import { Worker } from 'node:worker_threads'
import { bundle_flag } from '#scripts/build/bundle-flag'
import { launch_timing } from '#scripts/lane/launch-timing'
import { thread_entry } from '#scripts/run/thread-entry'
import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'
import type { BoardPorts } from './run-board-state'

// A live board's sounds prepared ahead of a theme's first showing (`prompts/performance.md`, no
// waiting at the moment of an action): a new build names every sound anew (`run-board-sound-name.ts`),
// so a theme's first showing on it would render its sounds on the board's thread. A thread of its own
// (`run-board-sound-prepare-worker.ts`) renders them instead: started by the first showing that lacks
// them, or once the board's first round is in where its sound switch is on — the sweep, which looks
// at every theme, renders what the store lacks and, with a full store, renders nothing and is closed.
// The board's side (`run-board-sound-prepare-book.ts`) asks it for the theme shown and closes it once
// it is idle. The thread never holds the board open; `run:board --timing` says each theme's time.

const WORKER_SCRIPT = 'scripts/run/board/run-board-sound-prepare-worker.ts'
const PHASE_PREFIX = 'sound prepared: '
const LOAD_PHASE = 'sound preparer: modules loaded in'

// The themes the thread sweeps first: the shown one, then the saved one.
interface PrepareStart {
	first: ReadonlyArray<string | undefined>
}

// What starts the thread, and the link to it.
type Spawn = (start: PrepareStart) => Link

interface Tally {
	theme: string
	renders: number
	cpu_ms: number
	wall_ms: number
}

function is_tally(value: unknown): value is Tally {
	return typeof value === 'object' && value !== null && 'renders' in value && 'wall_ms' in value
}

// The thread's module load as a `--timing` row: its time from the thread's start, and its CPU.
function is_load(value: unknown): value is { loaded_ms: number; cpu_ms: number } {
	if (typeof value !== 'object' || value === null) return false
	const { loaded_ms, cpu_ms } = value as Partial<Record<'loaded_ms' | 'cpu_ms', unknown>>

	return typeof loaded_ms === 'number' && typeof cpu_ms === 'number'
}

function noted_load(value: unknown): void {
	if (!is_load(value)) return
	launch_timing.mark(`${LOAD_PHASE} (cpu ${value.cpu_ms.toFixed(0)})`, value.loaded_ms)
}

// Each theme's tally as a `--timing` row: renders, the thread's CPU and the wall time.
function noted(value: unknown): void {
	noted_load(value)
	if (!is_tally(value)) return
	const { theme, renders, cpu_ms, wall_ms } = value

	launch_timing.mark(
		`${PHASE_PREFIX}${theme} (${String(renders)} renders, cpu ${cpu_ms.toFixed(0)})`,
		wall_ms,
	)
}

// The thread started and let go, its messages heard by the board's book; its end, whatever the cause,
// fails what it still held.
function spawn({ first }: PrepareStart): Link {
	const launch = thread_entry.launch_of(WORKER_SCRIPT, bundle_flag.is_bundled(), process.execArgv)
	const worker = new Worker(launch.url, {
		execArgv: launch.exec_argv,
		workerData: { first, compile_cache: getCompileCacheDir() },
	})

	worker.on('message', (value: unknown) => {
		noted(value)
		run_board_sound_prepare_book.heard(value)
	})
	worker.on('error', run_board_sound_prepare_book.gone)
	worker.on('exit', run_board_sound_prepare_book.gone)
	worker.unref()

	return {
		post: (message) => {
			worker.postMessage(message)
		},
		close: () => {
			worker.postMessage({ close: true })
		},
	}
}

// The ports of a board that prepares its sounds: a preparer offered to its first showings, and the
// sweep started once the board's first round is handed over, so neither its first frame nor its
// worker's first round waits on the thread's start.
function prepared_ports(
	ports: BoardPorts,
	start: PrepareStart,
	spawned: Spawn = spawn,
): BoardPorts {
	const state = { is_swept: false }

	run_board_sound_prepare_book.offer(() => spawned(start))

	return {
		...ports,
		gather: async (pace) => {
			const read = await ports.gather(pace)

			if (!state.is_swept) run_board_sound_prepare_book.sweep()
			state.is_swept = true

			return read
		},
	}
}

const run_board_sound_prepare_thread = { WORKER_SCRIPT, prepared_ports, spawn }

export { run_board_sound_prepare_thread }
