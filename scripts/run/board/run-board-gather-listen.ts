import { launch_timing, type TimedPhase } from '#scripts/lane/launch-timing'
import type { BoardDisplay } from './run-board-display'
import { run_board_fetch } from './run-board-fetch'
import { run_board_gather, type GatherRead } from './run-board-gather'
import type { BoardGather, DataPost } from './run-board-state'
import { run_board_timing } from './run-board-timing'

// The side of a gather worker (`run-board-gather-thread.ts`) that listens to it: each round it posts
// kept as the latest, a cue sounded once, and a round that threw or a worker that died said on the
// board. A live board's own thread listens to its worker through it, and the worker's draw
// (`run-board-tick-worker.ts`, joshuafolkken/kit#9216) to the rounds the worker posts itself.

const EMPTY_READ = run_board_gather.read_of(run_board_gather.FRESH_GATHER)
const WORKER_PHASE = 'worker: first answer'
// When the board received the worker's first round, on the board's clock.
const RECEIVED_PHASE = 'worker post received at'
const { reason_of } = run_board_fetch

// One round as the worker hands it over: the reads off this machine but the run's own, the GitHub,
// roster and snapshot data folded over them (`run-board-data.ts`), and the frame assembled over the
// run's read (`run-board-display.ts`) — none before a run starts — so the board draws without the
// run's read, whatever its size (joshuafolkken/kit#8160). The phases the worker timed ride along, so
// `run:board --timing` reads them on the board's own thread. A round with no new frame hands over its
// reads alone, with no `display` key: the board keeps drawing the last frame over them
// (joshuafolkken/kit#8330).
interface GatherPost {
	read: GatherRead & { local: undefined }
	display?: BoardDisplay | undefined
	data?: DataPost | undefined
	phases?: ReadonlyArray<TimedPhase> | undefined
}

// A round whose reads threw, handed over with why; the worker reads again next round.
interface FailedPost {
	failed: string
}

// The part of a worker the board listens to, and — where it asks the worker to draw
// (`run-board-tick-thread.ts`) — posts to.
interface GatherWorker {
	on: (event: 'message' | 'error' | 'exit', listener: (value: unknown) => void) => unknown
	unref: () => void
	postMessage?: ((value: unknown) => void) | undefined
}

interface Thread {
	worker: GatherWorker | undefined
	latest: BoardGather | undefined
	waiting: Array<(read: BoardGather) => void>
}

function is_post(value: unknown): value is GatherPost {
	return typeof value === 'object' && value !== null && 'read' in value
}

// A failed round is its reason alone: a draw's failed reply (`run-board-draw-ask.ts`), posted on the
// same port, also carries the ask it answers, so it is never taken for one.
function is_failed(value: unknown): value is FailedPost {
	if (typeof value !== 'object' || value === null) return false

	return Object.keys(value).length === 1 && 'failed' in value && typeof value.failed === 'string'
}

// Whether a worker's message is a round it posted — the one test for every listener on its port — and
// not a reply to the board's ask to draw.
function is_round(value: unknown): value is GatherPost | FailedPost {
	return is_post(value) || is_failed(value)
}

function settle(thread: Thread, read: BoardGather): void {
	thread.latest = read

	for (const resolve of thread.waiting.splice(0)) resolve(read)
}

// A post with no data — none stepped yet this round — keeps the last data handed over.
function data_of(thread: Thread, post: GatherPost): DataPost | undefined {
	return post.data ?? thread.latest?.data
}

// A cue no redraw has sounded yet rides on to the next frame, so the round's end handed over before a
// redraw does not drop the cue its early hand-over decided.
function display_of(thread: Thread, display: BoardDisplay | undefined): BoardDisplay | undefined {
	if (display === undefined) return undefined

	return { ...display, cue: display.cue ?? thread.latest?.display?.cue }
}

// A post with no frame keeps the last one, drawn over the post's reads.
function receive(thread: Thread, post: GatherPost): void {
	const { phases = [] } = post

	for (const phase of phases) launch_timing.mark(phase.name, phase.ms)
	const data = data_of(thread, post)
	const display = 'display' in post ? display_of(thread, post.display) : thread.latest?.display

	settle(thread, { ...post.read, data, display, read_failed_ms: undefined, read_error: undefined })
}

// A frame's cue is sounded once: the redraw that takes it leaves the frame without it.
function take_cue(thread: Thread): void {
	const { latest } = thread

	if (latest?.display?.cue === undefined) return

	thread.latest = { ...latest, display: { ...latest.display, cue: undefined } }
}

// A failed read keeps the last round on screen, said failed since its first failure and why until the
// next answers, so the board can say how stale it has gone (joshuafolkken/kit#8475).
function said_failed(thread: Thread, reason: string, now: () => number): void {
	const read_failed_ms = thread.latest?.read_failed_ms ?? now()

	settle(thread, { ...(thread.latest ?? EMPTY_READ), read_failed_ms, read_error: reason })
}

// A worker that threw or exited is started again on the next redraw.
function fail(thread: Thread, worker: GatherWorker, reason: string, now: () => number): void {
	if (thread.worker !== worker) return

	thread.worker = undefined
	said_failed(thread, reason, now)
}

// The first answer is timed from the spawn: the worker's start, its module load and its first read
// handed over — the early lane read when it lands first, else the round's end.
function listen(thread: Thread, worker: GatherWorker, now: () => number): void {
	const spawned_ms = now()

	worker.on('message', (value) => {
		if (!is_round(value)) return
		launch_timing.mark(WORKER_PHASE, now() - spawned_ms)
		launch_timing.mark_at(RECEIVED_PHASE)
		if (is_post(value)) run_board_timing.received(receive, thread, value)
		else said_failed(thread, value.failed, now)
	})
	worker.on('error', (error) => {
		fail(thread, worker, reason_of(error), now)
	})
	worker.on('exit', (code) => {
		fail(thread, worker, `exit ${String(code)}`, now)
	})
}

async function latest_of(thread: Thread): Promise<BoardGather> {
	if (thread.latest !== undefined) return thread.latest

	return await new Promise((resolve) => {
		thread.waiting.push(resolve)
	})
}

function keep(thread: Thread, read: BoardGather | undefined): void {
	thread.latest ??= read
}

// What a redraw draws: the latest round handed, its cue taken.
async function taken(thread: Thread): Promise<BoardGather> {
	const read = await latest_of(thread)

	take_cue(thread)

	return read
}

// A gatherer over a worker listened to at once from `seed`, so each round it posts is folded in as it
// comes and none waits in a queue for the first redraw (joshuafolkken/kit#9216: the worker's own draw,
// which `run:board --serve` never asks).
function listening(
	worker: GatherWorker,
	now: () => number,
	seed: BoardGather | undefined,
): () => Promise<BoardGather> {
	const thread: Thread = { worker, latest: seed, waiting: [] }

	listen(thread, worker, now)

	return async () => await taken(thread)
}

const run_board_gather_listen = {
	EMPTY_READ,
	is_round,
	keep,
	latest_of,
	listen,
	listening,
	take_cue,
	taken,
}

export { run_board_gather_listen }
export type { FailedPost, GatherPost, GatherWorker, Thread }
