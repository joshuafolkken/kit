import { setImmediate as turn } from 'node:timers/promises'
import { getHeapStatistics } from 'node:v8'
import { run_board_sound_beat } from './run-board-sound-beat'
import { run_board_sound_prepare, type Prepared } from './run-board-sound-prepare'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import {
	run_board_sound_prepare_queue,
	type Job,
	type PrepareQueue,
} from './run-board-sound-prepare-queue'
import { run_board_sound_wav } from './run-board-sound-wav'
import type { Theme } from './run-board-theme-defs'

// The sound preparer's thread (`run-board-sound-prepare-worker.ts`): it sweeps every theme, the ones
// the board shows first, producing what the store lacks (`run-board-sound-prepare.ts` → `prepared`),
// and takes the board's asks between jobs — a job is one synchronous production, so the one in flight
// finishes before an asked one starts (`run-board-sound-prepare-queue.ts`). It tells the board each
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

// What the thread was started with: the themes to sweep first, and the board's sources digest.
interface Setup {
	first: Array<Theme>
	digest: string | undefined
}

type Produce = (theme: Theme, ask: Omit<Job, 'id' | 'theme'>) => Prepared

// A running loop: its port, how a job is produced, its queue, whether the board closed it, and the wake
// of a wait for the board's next message.
interface Loop {
	port: LoopPort
	produce: Produce
	queue: PrepareQueue
	is_closed: boolean
	wake: () => void
}

function themes_in(value: unknown): Array<Theme> {
	return Array.isArray(value) ? value.filter((theme) => is_theme(theme)) : []
}

// The setup the thread's start data carries.
function setup_of(data: unknown): Setup {
	const { first, digest } = (typeof data === 'object' && data !== null ? data : {}) as Partial<
		Record<'first' | 'digest', unknown>
	>

	return { first: themes_in(first), digest: typeof digest === 'string' ? digest : undefined }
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
// taken before the first job, so an effect waiting on a sound goes before the sweep.
function drained(loop: Loop): void {
	const waiting = loop.port.receive?.()

	if (waiting === undefined) return
	on_message(loop, waiting.message)
	drained(loop)
}

// What the thread holds as it idles: its heap's physical pages and its external memory — what stays
// resident after a render, which V8 does not give back while the thread waits — so the board recycles a
// thread a sweep left large (`run-board-sound-prepare-book.ts` → `RECYCLE_BYTES`).
function held_bytes(): number {
	const { total_physical_size, external_memory } = getHeapStatistics()

	return total_physical_size + external_memory
}

// The board's next message waited for, the board told the thread is idle and what it holds.
async function idled(loop: Loop): Promise<void> {
	loop.port.postMessage({ idle: true, held_bytes: held_bytes() })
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
	await turn()
	await step(loop)
}

// Each sound rendered told, and a beat through a long one, so the board hears from a thread at work at
// least once a `BEAT_MS` (`run-board-sound-prepare-book.ts` → `SILENCE_MS`).
function beating(port: LoopPort): void {
	function told(): void {
		port.postMessage({ rendered: true })
	}

	run_board_sound_wav.on_render(told)
	run_board_sound_beat.on_beat(told, BEAT_MS)
}

// The sweep and the board's asks worked until the board closes the thread. A thread whose code names
// its sounds by another digest than the board's (a source file changed since the board started) says
// so and ends having written nothing: its sounds would carry names the board never asks for, and it
// never takes the board's digest, which would put its new code's sounds under the old code's names.
async function run(
	port: LoopPort,
	setup: Setup,
	produce: Produce = run_board_sound_prepare.prepared,
): Promise<void> {
	if (setup.digest !== run_board_sound_wav.digest()) {
		port.postMessage({ mismatch: true })

		return
	}

	const loop: Loop = {
		port,
		produce,
		queue: queue_of(run_board_sound_prepare.order_of(setup.first)),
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

export { run_board_sound_prepare_loop, type LoopPort, type Setup }
