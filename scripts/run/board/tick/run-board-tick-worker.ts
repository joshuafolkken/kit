import {
	run_board_draw_ask,
	type DrawAnswer,
	type DrawAsk,
	type DrawReply,
	type DrawSink,
} from '#scripts/run/board/run-board-draw-ask'
import { run_board_fetch } from '#scripts/run/board/run-board-fetch'
import {
	run_board_gather_listen,
	type GatherWorker,
} from '#scripts/run/board/run-board-gather-listen'
import { run_board_gather_thread } from '#scripts/run/board/run-board-gather-thread'
import type { HitMap } from '#scripts/run/board/run-board-hit'
import type { Link } from '#scripts/run/board/run-board-link'
import { run_board_state, type BoardPorts } from '#scripts/run/board/run-board-state'
import { run_board_timing } from '#scripts/run/board/run-board-timing'
import { run_board_wire_terminal } from '#scripts/run/board/wire/run-board-wire-terminal'
import { run_board_tick_shown } from './run-board-tick-shown'

// joshuafolkken/kit#9216: a live terminal board's base drawn on its gather worker
// (`run-board-gather-worker.ts`), so the board's own thread only writes it and turns the frames between
// seconds. The worker draws each base the board asks for (`run-board-tick-thread.ts`) through the tick a
// browser draws a round with (`run-board-tick-shown.ts`), over the rounds it posts itself, put through
// the projection a browser's take (`run-board-wire-terminal.ts`) — one path from the data to the base.
// A base asked ahead is drawn `LEAD_MS` before its second; an ask a newer one replaced before its draw
// is answered skipped, and a draw that throws is answered failed. Its draws sound no cue: the board
// sounds the cue of the round it gathered.

const { LEAD_MS, is_ask, rebuilt, sink_scroll, view_of } = run_board_draw_ask
const { FRESH_STATE } = run_board_state
const NO_HITS: HitMap = { hits: [], columns: 0 }

// The worker's own rounds, posted back into a gatherer as a worker's posts reach the board: what reads
// the rounds — the latest kept, a cue taken once, a failed round said — is the board's own
// (`run-board-gather-listen.ts`).
interface Loopback extends GatherWorker {
	emit: (value: unknown) => void
}

// A loopback holds no thread to let go of.
function no_unref(): void {
	// nothing holds the process
}

// The gatherer listens from the start (`run-board-gather-listen.ts` → `listening`), so a round is
// folded in as it is posted and none is held — a worker no board asks to draw (`run:board --serve`)
// keeps no queue of them.
function loopback(): Loopback {
	const listeners: Array<(value: unknown) => void> = []

	return {
		on: (event, listener) => {
			if (event === 'message') listeners.push(listener)
		},
		unref: no_unref,
		emit: (value) => {
			for (const listener of listeners) listener(value)
		},
	}
}

// Where the worker answers, the links it draws, its clock, and the clock it times its draws on.
interface DrawerIo {
	post: (reply: DrawReply) => void
	link: Link
	now: () => number
	clock: () => number
}

interface Pending {
	ask: DrawAsk
	timer: ReturnType<typeof setTimeout>
}

// `fed` counts the rounds fed; `read` is that count when the draw under way read its round.
interface Drawer {
	io: DrawerIo
	gather: BoardPorts['gather']
	pending: Pending | undefined
	chain: Promise<void>
	fed: number
	read: number
}

// What the worker hands the drawer: the board's asks, and every round it posts.
interface DrawerHandle {
	ask: (value: unknown) => void
	feed: (value: unknown) => void
}

function hits_of(sink: DrawSink): HitMap | undefined {
	const { current } = sink.hits

	return current === NO_HITS ? undefined : current
}

// One base drawn as `ask` says, through the tick a browser draws a round with.
async function answer_of(drawer: Drawer, ask: DrawAsk): Promise<DrawAnswer> {
	const draws = run_board_timing.no_draws()
	const sink: DrawSink = { hits: { current: NO_HITS }, scroll: sink_scroll(ask.setting) }
	const ports = {
		...rebuilt(ask.setting, sink, drawer.io.link, ask.frame_stat),
		gather: drawer.gather,
		now: () => ask.at_ms,
		time_draw: run_board_timing.draw_timer(draws, drawer.io.clock),
	}
	const state = await run_board_tick_shown.tick({ ...FRESH_STATE, ...ask.view }, ports)

	return {
		answer: ask.ask,
		fed: drawer.read,
		written: sink.written,
		hits: hits_of(sink),
		scroll: sink.scroll?.current,
		view: view_of(state),
		draws: { tick: draws.tick, view: draws.view },
	}
}

async function drawn(drawer: Drawer, ask: DrawAsk): Promise<void> {
	try {
		drawer.io.post(await answer_of(drawer, ask))
	} catch (error) {
		drawer.io.post({ answer: ask.ask, failed: run_board_fetch.reason_of(error) })
	}
}

// `ask` drawn once the draw before it is done.
async function after(previous: Promise<void>, drawer: Drawer, ask: DrawAsk): Promise<void> {
	await previous
	await drawn(drawer, ask)
}

// The ask waiting for its moment, answered skipped: a newer one replaced it.
function skip_pending(drawer: Drawer): void {
	const { pending } = drawer

	if (pending === undefined) return
	clearTimeout(pending.timer)
	drawer.pending = undefined
	drawer.io.post({ answer: pending.ask.ask, skipped: true })
}

// An ask drawn `LEAD_MS` before its second — at once where that is past — one draw at a time.
function asked(drawer: Drawer, ask: DrawAsk): void {
	skip_pending(drawer)
	const wait_ms = Math.max(0, ask.at_ms - LEAD_MS - drawer.io.now())
	const timer = setTimeout(() => {
		drawer.pending = undefined
		drawer.chain = after(drawer.chain, drawer, ask)
	}, wait_ms)

	drawer.pending = { ask, timer }
}

// The rounds read with the count of rounds fed taken first, in the same step: the worker posts a round
// before it feeds it and answers after the draw, so a board that has the answer holds every round the
// count names, and a round read past it only lowers the count, which the board then refuses.
function counted(drawer: Drawer, rounds: BoardPorts['gather']): BoardPorts['gather'] {
	return async (pace) => {
		drawer.read = drawer.fed

		return await rounds(pace)
	}
}

// The worker's own rounds, from the round `seed` holds: the one the board held, drawn at once where the
// worker was started again, so its first base waits on no round.
function seeded_rounds(back: Loopback, io: DrawerIo, seed: unknown): BoardPorts['gather'] {
	return run_board_gather_listen.listening(back, io.now, run_board_gather_thread.seeded_round(seed))
}

// The drawer of a worker seeded with `seed`, over the rounds it is fed.
function drawer_of(io: DrawerIo, seed: unknown): DrawerHandle {
	const back = loopback()
	const rounds = seeded_rounds(back, io, seed)
	const drawer: Drawer = {
		io,
		gather: rounds,
		pending: undefined,
		chain: Promise.resolve(),
		fed: 0,
		read: 0,
	}

	drawer.gather = run_board_wire_terminal.relayed(counted(drawer, rounds))

	return {
		ask: (value) => {
			if (is_ask(value)) asked(drawer, value)
		},
		feed: (value) => {
			drawer.fed += 1
			back.emit(value)
		},
	}
}

const run_board_tick_worker = { drawer_of }

export { run_board_tick_worker }
export type { DrawerHandle, DrawerIo }
