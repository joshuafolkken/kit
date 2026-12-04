import { run_board_sound_beat } from './run-board-sound-beat'
import { run_board_sound_cue_file } from './run-board-sound-cue-file'
import { run_board_sound_prepare, type Prepared } from './run-board-sound-prepare'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import {
	run_board_sound_prepare_queue,
	type Job,
	type PrepareQueue,
} from './run-board-sound-prepare-queue'
import { run_board_sound_wav } from './run-board-sound-wav'
import type { Theme } from './run-board-theme-defs'

// The sound preparer's thread — a Node thread (`run-board-sound-prepare-worker.ts`) or a browser's
// worker (`run-board-web-sound-worker.ts`), each with its own host (`LoopHost`): it produces what the
// board asks and the store lacks (`run-board-sound-prepare.ts` → `prepared`), nothing else — a theme never shown
// is never prepared — taking the asks between jobs: a job is one synchronous production, so the one in
// flight finishes before an asked one starts (`run-board-sound-prepare-queue.ts`). It tells the board each
// job's start, each sound it renders and the job's end, done or failed
// (`run-board-sound-prepare-book.ts`); once its queue is empty it says it is idle and what it holds,
// and waits with no timer running: the board keeps it, recycles it or closes it, and its asks on their
// way arrive and are worked. Only the board's close ends it, so no ask is lost.

const { is_idle, queue_of, request, settle, take } = run_board_sound_prepare_queue
const { is_theme } = run_board_sound_prepare
// How often a long render says the thread is alive: well inside the board's `SILENCE_MS`.
const BEAT_MS = 250

// The board's end of the thread: its asks and its close in, each job's moves out; `receive` takes a
// message already waiting, none where none waits (`node:worker_threads` → `receiveMessageOnPort`).
interface LoopPort {
	on: (event: 'message', listener: (value: unknown) => void) => unknown
	postMessage: (value: unknown) => void
	receive?: (() => { message: unknown } | undefined) | undefined
}

// What the loop reads of the thread it runs on, nothing of Node's here, so a browser's worker runs it
// too: a turn of the thread's own loop between jobs, so asks are read; what the thread holds as it
// idles (`idled`), which a Node thread reads off its heap and a browser's cannot (0); and the thread's
// CPU time so far, for `run:board --timing` (`run-board-sound-prepare-host.ts` is Node's).
interface LoopHost {
	turn: () => Promise<unknown>
	held_bytes: () => number
	cpu_ms: () => number
}

// What the thread was started with: the board's sources digest.
interface Setup {
	digest: string | undefined
}

type Produce = (theme: Theme, ask: Omit<Job, 'id' | 'theme'>) => Prepared

// A running loop: its port, its host, how a job is produced, its queue, whether the board closed it,
// and the wake of a wait for the board's next message.
interface Loop {
	port: LoopPort
	host: LoopHost
	produce: Produce
	queue: PrepareQueue
	is_closed: boolean
	wake: () => void
}

// The setup the thread's start data carries.
function setup_of(data: unknown): Setup {
	const { digest } = (typeof data === 'object' && data !== null ? data : {}) as Partial<
		Record<'digest', unknown>
	>

	return { digest: typeof digest === 'string' ? digest : undefined }
}

// A board's ask of a theme this thread knows (`run-board-sound-prepare-ask.ts`).
function asked(value: object): Job | undefined {
	const job = run_board_sound_prepare_ask.ask_in(value)

	return job !== undefined && is_theme(job.theme) ? job : undefined
}

// A board's message taken: its close, or its ask queued.
function on_message(loop: Loop, value: unknown): void {
	if (typeof value !== 'object' || value === null) return
	if ('close' in value) loop.is_closed = true
	const job = asked(value)

	if (job !== undefined) request(loop.queue, job)
	loop.wake()
}

// One job produced: its start told, then its tally as done, or its failure, each by the ask's id.
function produced(loop: Loop, job: Job): void {
	const { id, theme, ...ask } = job

	if (!is_theme(theme)) return
	loop.port.postMessage({ id, theme, event: 'start' })

	try {
		loop.port.postMessage({ ...loop.produce(theme, ask), id, theme: id, event: 'done' })
	} catch {
		loop.port.postMessage({ id, theme, event: 'fail' })
	}
}

// The asks the board posted while the thread loaded — a recycled thread's successor's among them —
// taken before the first job, in their order.
function drained(loop: Loop): void {
	const waiting = loop.port.receive?.()

	if (waiting === undefined) return
	on_message(loop, waiting.message)
	drained(loop)
}

// The board's next message waited for, the board told the thread is idle and what it holds — what
// stays resident after a render — so the board recycles a thread its renders left large
// (`run-board-sound-prepare-book.ts` → `RECYCLE_BYTES`).
async function idled(loop: Loop): Promise<void> {
	loop.port.postMessage({ idle: true, held_bytes: loop.host.held_bytes() })
	await new Promise<void>((resolve) => {
		loop.wake = resolve
	})
}

// Whether the board has closed the thread: read afresh, as a message sets it between awaits.
function is_closed(loop: Loop): boolean {
	return loop.is_closed
}

// Jobs produced one at a time, a turn of the thread's loop between them so asks are read, until the
// board closes the thread.
async function step(loop: Loop): Promise<void> {
	// A close that arrived between jobs ends the loop before it idles again; one that woke it, after.
	if (is_closed(loop)) return
	if (is_idle(loop.queue)) await idled(loop)
	if (is_closed(loop)) return
	const job = take(loop.queue)

	if (job !== undefined) produced(loop, job)
	settle(loop.queue)
	await loop.host.turn()
	await step(loop)
}

// Each sound rendered told, and a beat through a long one, so the board hears from a thread at work at
// least once a `BEAT_MS` (`run-board-sound-prepare-book.ts` → `SILENCE_MS`); then the board's cues the
// store lacks made, before the first job — a few ms, and a board only reads them
// (`run-board-sound-cue-file.ts`).
function beating(port: LoopPort): void {
	function told(): void {
		port.postMessage({ rendered: true })
	}

	run_board_sound_wav.on_render(told)
	run_board_sound_beat.on_beat(told, BEAT_MS)
	run_board_sound_cue_file.made()
}

// The board's asks worked until the board closes the thread, each produced by `produce` — by default
// the ask prepared (`run-board-sound-prepare.ts`), its CPU read off `host`. A thread whose code names
// its sounds by another digest than the board's (a source file changed since the board started) says
// so and ends having written nothing: its sounds would carry names the board never asks for, and it
// never takes the board's digest, which would put its new code's sounds under the old code's names.
async function run(
	port: LoopPort,
	setup: Setup,
	host: LoopHost,
	produce: Produce = (theme, ask) => run_board_sound_prepare.prepared(theme, ask, host.cpu_ms),
): Promise<void> {
	if (setup.digest !== run_board_sound_wav.digest()) {
		port.postMessage({ mismatch: true })

		return
	}

	const loop: Loop = {
		port,
		host,
		produce,
		queue: queue_of(),
		is_closed: false,
		wake: (): void => undefined,
	}

	port.on('message', (value) => {
		on_message(loop, value)
	})
	beating(port)
	drained(loop)
	await step(loop)
}

const run_board_sound_prepare_loop = { run, setup_of }

export { run_board_sound_prepare_loop, type LoopHost, type LoopPort, type Setup }
