import {
	run_board_draw_ask,
	type DrawAnswer,
	type DrawAsk,
	type DrawReply,
	type DrawSetting,
} from '#scripts/run/board/run-board-draw-ask'
import { run_board_fetch } from '#scripts/run/board/run-board-fetch'
import {
	run_board_gather_listen,
	type GatherWorker,
} from '#scripts/run/board/run-board-gather-listen'
import type { Seed } from '#scripts/run/board/run-board-gather-thread'
import { run_board_layer } from '#scripts/run/board/run-board-layer'
import type {
	BoardGather,
	BoardPorts,
	BoardState,
	Pace,
	Tick,
} from '#scripts/run/board/run-board-state'
import { run_board_timing } from '#scripts/run/board/run-board-timing'
import { run_board_timing_frames } from '#scripts/run/board/run-board-timing-frames'
import { run_board_wire_terminal } from '#scripts/run/board/wire/run-board-wire-terminal'
import { run_board_tick } from './run-board-tick'

// joshuafolkken/kit#9216: a live terminal board's redraw with its base drawn on the gather worker
// (`run-board-tick-worker.ts`), so on an ordinary second this thread only writes the base and turns the
// frames between seconds. The worker draws the next second's base ahead of it; a redraw takes that base
// where nothing the draw reads moved since it was asked, no round came after the one it was drawn
// over, and the redraw falls in its second. Any other
// redraw — the first, the one right after a fold, a resize or a switch of look, and one whose base the
// worker has not drawn yet — draws its base here (`drawn_here`), through the same tick, so no base
// drawn for the old screen shows and the new one shows as soon as before: the worker's reads hold its
// thread for hundreds of ms at a time, too long to wait on. The answer is applied as the board's own draw applied it: the cue of the round
// sounded, the click spans kept, the base written in the look that drew it. A worker that dies answers every ask failed,
// and the redraw is survived as any failed one (`run-board-live.ts` → `surviving`).

const { boundary_after } = run_board_layer
const { is_reply, key_of, setting_of, view_of } = run_board_draw_ask
const SECOND_MS = 1000
const NO_WORKER = 'run:board: no worker to draw the base'

type Spawn = (seed: Seed | undefined) => GatherWorker

interface Waiter {
	resolve: (reply: DrawReply) => void
	reject: (error: Error) => void
}

// The base asked for the next second: its second, what its draw read, the state it is drawn over, and
// the base once the worker drew it.
interface Ahead {
	at_ms: number
	key: string
	from: BoardState
	drawn: DrawAnswer | undefined
}

// The worker asked, the asks it holds, the base asked ahead, and the board's gather put through the
// projection (`run-board-wire-terminal.ts`) for a base drawn here.
interface Asking {
	worker: GatherWorker | undefined
	// The rounds this worker posted, counted as they arrive, in the order the worker fed them itself.
	received: number
	count: number
	waiting: Map<number, Waiter>
	ahead: Ahead | undefined
	relay: BoardPorts['gather'] | undefined
	// The round this redraw gathered, which the relay hands a base drawn here.
	round: BoardGather
}

// One redraw's moment: the state, the ports and what they read, and when.
interface Moment {
	state: BoardState
	ports: BoardPorts
	setting: DrawSetting
	now_ms: number
}

function replied(asking: Asking, reply: DrawReply): void {
	const waiter = asking.waiting.get(reply.answer)

	if (waiter === undefined) return
	asking.waiting.delete(reply.answer)
	if ('failed' in reply) waiter.reject(new Error(reply.failed))
	else waiter.resolve(reply)
}

// Every ask a worker that died held answered failed.
function failed_all(asking: Asking, worker: GatherWorker | undefined, reason: string): void {
	if (asking.worker !== worker) return
	const waiters = [...asking.waiting.values()]

	asking.worker = undefined
	asking.ahead = undefined
	asking.waiting.clear()
	for (const waiter of waiters) waiter.reject(new Error(reason))
}

function attach(asking: Asking, worker: GatherWorker): void {
	failed_all(asking, asking.worker, NO_WORKER)
	asking.worker = worker
	asking.received = 0
	worker.on('message', (value) => {
		if (is_reply(value)) replied(asking, value)
		else if (run_board_gather_listen.is_round(value)) asking.received += 1
	})
	worker.on('error', (error) => {
		failed_all(asking, worker, run_board_fetch.reason_of(error))
	})
	worker.on('exit', (code) => {
		failed_all(asking, worker, `exit ${String(code)}`)
	})
}

async function ask(asking: Asking, body: Omit<DrawAsk, 'ask'>): Promise<DrawReply> {
	const { worker } = asking

	if (worker?.postMessage === undefined) throw new Error(NO_WORKER)
	asking.count += 1
	const id = asking.count
	const reply = new Promise<DrawReply>((resolve, reject) => {
		asking.waiting.set(id, { resolve, reject })
	})

	worker.postMessage({ ...body, ask: id })

	return await reply
}

// Demo mode's stat row as the board reads it now, at the ask, for the base shown a second later;
// none outside demo mode, which draws none.
function frame_stat_of(moment: Moment): string | undefined {
	if (moment.setting.demo === undefined) return undefined

	return run_board_timing_frames.live_text(moment.now_ms)
}

function body_of(moment: Moment, at_ms: number): Omit<DrawAsk, 'ask'> {
	const { setting, state } = moment

	return { at_ms, setting, view: view_of(state), frame_stat: frame_stat_of(moment) }
}

function is_in_second(ahead: Ahead, now_ms: number): boolean {
	return ahead.at_ms <= now_ms && now_ms < ahead.at_ms + SECOND_MS
}

// Whether the base asked ahead is this redraw's: drawn over this state, as the ports read now, over the
// round this redraw gathered — as many rounds received as the worker had fed when it read its own —
// for the second the redraw falls in.
function is_fit(ahead: Ahead, drawn: DrawAnswer, moment: Moment & { received: number }): boolean {
	const is_same = ahead.from === moment.state && ahead.key === key_of(moment.setting)

	return is_same && drawn.fed === moment.received && is_in_second(ahead, moment.now_ms)
}

// The base asked ahead where it is this redraw's — already drawn, fit to it, over a round with data,
// and over the round this redraw gathered: the worker posted no round after it read its own — else
// none: the base asked ahead is dropped and this redraw draws here, one draw on this thread, so a cue
// sounds once, on its own round's frame. The redraw never waits on the worker, whose reads can hold its
// thread past the second.
function taken(asking: Asking, moment: Moment, round: BoardGather): DrawAnswer | undefined {
	const { ahead } = asking

	asking.ahead = undefined
	if (ahead?.drawn === undefined || round.data === undefined) return undefined

	return is_fit(ahead, ahead.drawn, { ...moment, received: asking.received })
		? ahead.drawn
		: undefined
}

// The base asked ahead kept once it is drawn; one skipped or failed is never drawn.
async function landed(ahead: Ahead, reply: Promise<DrawReply>): Promise<void> {
	try {
		const answer = await reply

		if ('view' in answer) ahead.drawn = answer
	} catch {
		// the redraw draws its base here
	}
}

// The next second's base asked for over the state just drawn, where a worker is up to draw it.
function ask_ahead(asking: Asking, moment: Moment): void {
	if (asking.worker === undefined) return
	const at_ms = boundary_after(moment.ports.now(), SECOND_MS)
	const ahead: Ahead = { at_ms, key: key_of(moment.setting), from: moment.state, drawn: undefined }

	asking.ahead = ahead
	void landed(ahead, ask(asking, body_of(moment, at_ms)))
}

// The click spans and the clamped scroll the base drew, taken as the board's own.
function hit(ports: BoardPorts, answer: DrawAnswer): void {
	if (answer.hits !== undefined && ports.hits !== undefined) ports.hits.current = answer.hits
	const { scroll } = answer

	if (scroll !== undefined && ports.scroll !== undefined) ports.scroll.current = scroll
}

function look_ports(ports: BoardPorts, answer: DrawAnswer): BoardPorts {
	return answer.written?.look === 'plain' ? (ports.plain_ports ?? ports) : ports
}

// The answer applied in the order the board's own draw applies it: the cue the redraw's round decided,
// the click spans, the base.
function applied(moment: Moment, answer: DrawAnswer, round: BoardGather): BoardState {
	const { ports, state } = moment
	const cue = round.display?.cue

	run_board_timing.took(answer.draws)

	return run_board_timing.drawn(ports, 'base', () => {
		if (cue !== undefined) ports.cue?.(cue)
		hit(ports, answer)
		if (answer.written !== undefined) look_ports(ports, answer).write(answer.written.text)

		return { ...state, ...answer.view }
	})
}

// A base drawn here over the same projection of the redraw's round, a posted round through the halves
// of the tick the worker draws with (`run-board-tick-shown.ts`): the redraw that has no base drawn
// ahead — the first, the one right after a fold, a resize or a switch of look, and one over a round no
// worker posted data with (one that died before its first), stepped here as the board always drew it —
// so it shows the new screen as soon as before, never waiting on a worker busy with its reads.
async function drawn_here(asking: Asking, moment: Moment, pace: Pace): Promise<BoardState> {
	asking.relay ??= run_board_wire_terminal.relayed(async () => asking.round)

	return await run_board_tick.tick(moment.state, { ...moment.ports, gather: asking.relay }, pace)
}

// Each redraw gathers its round once here. The cue it decided is sounded here, whichever path draws the
// base — the board's gather takes it once — so the worker's draws sound none: no cue is lost to a
// worker that dies, nor sounded twice.
async function remote_tick(
	asking: Asking,
	state: BoardState,
	ports: BoardPorts,
	pace: Pace = 'background',
): Promise<BoardState> {
	asking.round = await ports.gather(pace)
	const moment = { state, ports, setting: setting_of(ports), now_ms: ports.now() }
	const drawn = taken(asking, moment, asking.round)
	const next =
		drawn === undefined
			? await drawn_here(asking, moment, pace)
			: applied(moment, drawn, asking.round)

	ask_ahead(asking, { ...moment, state: next })

	return next
}

// The live board's spawn, each worker it starts asked to draw, and the redraw that asks it.
function remote(spawn: Spawn): { spawn: Spawn; tick: Tick } {
	const asking: Asking = {
		worker: undefined,
		received: 0,
		count: 0,
		waiting: new Map(),
		ahead: undefined,
		relay: undefined,
		round: run_board_gather_listen.EMPTY_READ,
	}

	return {
		spawn: (seed) => {
			const worker = spawn(seed)

			attach(asking, worker)

			return worker
		},
		tick: async (state, ports, pace) => await remote_tick(asking, state, ports, pace),
	}
}

const run_board_tick_thread = { remote }

export { run_board_tick_thread }
