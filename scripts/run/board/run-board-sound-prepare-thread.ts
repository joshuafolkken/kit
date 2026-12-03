import { getCompileCacheDir } from 'node:module'
import { Worker } from 'node:worker_threads'
import { bundle_flag } from '#scripts/build/bundle-flag'
import { launch_timing } from '#scripts/lane/launch-timing'
import { thread_entry } from '#scripts/run/thread-entry'
import type { Prepared } from './run-board-sound-prepare'
import { run_board_sound_prepare_wait } from './run-board-sound-prepare-wait'
import type { BoardPorts } from './run-board-state'

// A live board's sounds prepared ahead of a theme's first showing (`prompts/performance.md`, no
// waiting at the moment of an action): a new build names every sound anew (`run-board-sound-name.ts`),
// so a theme's first showing on it would render its sounds on the board's thread under the preparing
// mark. Once the board has its first round — its first frame and its first reads not waited on — a
// thread of its own (`run-board-sound-prepare-worker.ts`) renders whatever of every theme's
// first-showing sounds the store lacks, the shown theme first, then the saved one, then the rest, and
// ends. While it runs, a first showing whose sounds are missing asks it for that theme and waits under
// the mark rather than rendering them itself (`run-board-sound-prepare-wait.ts`), so a theme is never
// produced twice at once. The thread never holds the board open; `run:board --timing` says each
// theme's time.

const WORKER_SCRIPT = 'scripts/run/board/run-board-sound-prepare-worker.ts'
const PHASE_PREFIX = 'sound prepared: '

// The themes the thread prepares, in the order their statuses are kept, and the ones it does first.
interface PrepareStart {
	themes: ReadonlyArray<string>
	first: ReadonlyArray<string | undefined>
}

// What starts the thread.
type Spawn = (start: PrepareStart) => void

function is_prepared(value: unknown): value is Prepared {
	return typeof value === 'object' && value !== null && 'theme' in value && 'wall_ms' in value
}

// Each theme's tally as a `--timing` row: renders, the thread's CPU and the wall time.
function noted(value: unknown): void {
	if (!is_prepared(value)) return
	const { theme, renders, cpu_ms, wall_ms } = value

	launch_timing.mark(
		`${PHASE_PREFIX}${theme} (${String(renders)} renders, cpu ${cpu_ms.toFixed(0)})`,
		wall_ms,
	)
}

// The thread started, attached to the board's first showings and let go; once it ends or fails, the
// first showings render as before.
function spawn({ themes, first }: PrepareStart): void {
	const launch = thread_entry.launch_of(WORKER_SCRIPT, bundle_flag.is_bundled(), process.execArgv)
	const status = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT * themes.length))
	const worker = new Worker(launch.url, {
		execArgv: launch.exec_argv,
		workerData: { themes, first, status, compile_cache: getCompileCacheDir() },
	})

	run_board_sound_prepare_wait.attach({
		themes,
		status,
		ask: (theme) => {
			worker.postMessage({ front: theme })
		},
	})
	worker.on('message', noted)
	worker.on('error', run_board_sound_prepare_wait.detach)
	worker.on('exit', run_board_sound_prepare_wait.detach)
	worker.unref()
}

// The ports of a board that prepares its sounds: a preparer offered to its first showings — started at
// once by one whose sounds are missing (`run-board-sound-prepare-wait.ts`) — and started once the
// board's first round is handed over where none has been by then.
function prepared_ports(
	ports: BoardPorts,
	start: PrepareStart,
	spawned: Spawn = spawn,
): BoardPorts {
	const state = { is_started: false }

	run_board_sound_prepare_wait.offer(() => {
		state.is_started = true
		spawned(start)
	})

	return {
		...ports,
		gather: async (pace) => {
			const read = await ports.gather(pace)

			if (!state.is_started) run_board_sound_prepare_wait.ensure()

			return read
		},
	}
}

const run_board_sound_prepare_thread = { WORKER_SCRIPT, prepared_ports, spawn }

export { run_board_sound_prepare_thread }
