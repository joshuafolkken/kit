import { getCompileCacheDir } from 'node:module'
import { Worker } from 'node:worker_threads'
import { bundle_flag } from '#scripts/build/bundle-flag'
import { launch_timing } from '#scripts/lane/launch-timing'
import { unref_timer } from '#scripts/lib/unref-timer'
import { thread_entry } from '#scripts/run/thread-entry'
import { run_board_sound_prepare_book, type Link, type Timer } from './run-board-sound-prepare-book'
import { run_board_sound_wav } from './run-board-sound-wav'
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
const BOARD_RENDERS_PHASE = 'sound preparer closed: board thread renders'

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

// How the board reaches `worker`: its asks posted, and its close.
function link_of(worker: Worker): Link {
	return {
		post: (message) => {
			worker.postMessage(message)
		},
		close: () => {
			worker.postMessage({ close: true })
			// How many sounds the board's own thread rendered by now, the last row at the board's leave.
			launch_timing.mark(`${BOARD_RENDERS_PHASE} ${String(run_board_sound_wav.render_count())}`, 0)
		},
	}
}

// A thread's beat while its modules still load (`run-board-sound-prepare-worker.ts`): heard as from a
// live thread, not as one that ran.
function is_loading(value: unknown): boolean {
	return typeof value === 'object' && value !== null && 'loading' in value
}

// The thread's events the board listens to.
interface Listened {
	on: (event: 'message' | 'error' | 'exit', listener: (value: unknown) => void) => unknown
}

// `worker`'s events heard by the board's book as `link`'s. A thread that never ran — an uncaught error
// or an end before its first message, which it posts once its modules are loaded (a module not
// installed yet after a pull) — is dropped for good, so the board renders on its own thread as a board
// with no preparer. A thread that ran — its first message heard — and then errors or ends fails only
// what it still held, and the next ask starts another. Only an ask starts one, and a showing asks once
// (its failed entry leaves it silent until it is shown again), so a thread that errors on every start
// costs one start per showing. A production that fails on a running thread is its `fail` message: that
// entry alone fails.
function listened(worker: Listened, link: Link): void {
	const book = run_board_sound_prepare_book
	const state = { has_run: false }

	function ended(): void {
		if (state.has_run) book.gone(link)
		else book.dropped(link)
	}

	worker.on('message', (value) => {
		state.has_run ||= !is_loading(value)
		noted(value)
		book.heard(link, value)
	})
	worker.on('error', ended)
	worker.on('exit', ended)
}

// The thread started and let go, given the board's sources digest (it writes nothing under another),
// its events heard by the board's book (`listened`).
function spawn({ first }: PrepareStart): Link {
	const launch = thread_entry.launch_of(WORKER_SCRIPT, bundle_flag.is_bundled(), process.execArgv)
	const digest = run_board_sound_wav.digest()
	const worker = new Worker(launch.url, {
		execArgv: launch.exec_argv,
		workerData: { first, digest, compile_cache: getCompileCacheDir() },
	})
	const link = link_of(worker)

	listened(worker, link)
	worker.unref()

	return link
}

// The book's silence deadline (`run-board-sound-prepare-book.ts` → `watched`): it never holds the
// board's process open.
function let_go_timer(fire: () => void, ms: number): () => void {
	const timer = unref_timer.detached(setTimeout(fire, ms))

	return () => {
		clearTimeout(timer)
	}
}

// The ports of a board that prepares its sounds: a preparer offered to its first showings, and the
// sweep started once the board's first round is handed over, so neither its first frame nor its
// worker's first round waits on the thread's start.
function prepared_ports(
	ports: BoardPorts,
	start: PrepareStart,
	spawned: Spawn = spawn,
	timer: Timer = let_go_timer,
): BoardPorts {
	const state = { is_swept: false }

	run_board_sound_prepare_book.offer(() => spawned(start), timer)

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

const run_board_sound_prepare_thread = { WORKER_SCRIPT, let_go_timer, listened, prepared_ports }

export { run_board_sound_prepare_thread }
