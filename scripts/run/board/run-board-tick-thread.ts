import {
	run_board_draw_ask,
	type DrawAnswer,
	type DrawAsk,
	type DrawReply,
	type DrawSetting,
} from './run-board-draw-ask'
import { run_board_fetch } from './run-board-fetch'
import type { GatherWorker } from './run-board-gather-listen'
import type { Seed } from './run-board-gather-thread'
import { run_board_layer } from './run-board-layer'
import type { BoardPorts, BoardState, Pace, Tick } from './run-board-state'
import { run_board_tick } from './run-board-tick'
import { run_board_timing } from './run-board-timing'
import { run_board_timing_frames } from './run-board-timing-frames'
import { run_board_wire_terminal } from './run-board-wire-terminal'

// joshuafolkken/kit#9216: a live terminal board's redraw with its base drawn on the gather worker
// (`run-board-tick-worker.ts`), so on an ordinary second this thread only writes the base and turns the
// frames between seconds. The worker draws the next second's base ahead of it; a redraw takes that base
// where nothing the draw reads moved since it was asked and the redraw falls in its second. Any other
// redraw — the first, and the one right after a fold, a resize or a switch of look — draws its base
// here (`drawn_here`), through the same tick, so no base drawn for the old screen shows and the new one
// shows as soon as before: the worker's reads hold its thread for hundreds of ms at a time, too long
// to wait on there. The answer is applied as the board's own draw applied it: the cue sounded, the click
// spans kept, the base written in the look that drew it. A worker that dies answers every ask failed,
// and the redraw is survived as any failed one (`run-board-live.ts` → `surviving`).

const { boundary_after } = run_board_layer
const { is_reply, key_of, setting_of, view_of } = run_board_draw_ask
const SECOND_MS = 1000
const NO_WORKER = 'run:board: no worker to draw the base'
const SKIPPED = 'run:board: the base asked for was replaced'

type Spawn = (seed: Seed | undefined) => GatherWorker

interface Waiter {
	resolve: (reply: DrawReply) => void
	reject: (error: Error) => void
}

// The base asked for the next second: its second, what its draw read, the state it is drawn over.
interface Ahead {
	at_ms: number
	key: string
	from: BoardState
	reply: Promise<DrawReply>
}

// The worker asked, the asks it holds, the base asked ahead, and the board's gather put through the
// projection (`run-board-wire-terminal.ts`) for a base drawn here.
interface Asking {
	worker: GatherWorker | undefined
	count: number
	waiting: Map<number, Waiter>
	ahead: Ahead | undefined
	relay: BoardPorts['gather'] | undefined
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
	worker.on('message', (value) => {
		if (is_reply(value)) replied(asking, value)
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

// Demo mode's stat row as the board reads it now; none outside demo mode, which draws none.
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

// Whether the base asked ahead is this redraw's: drawn over this state, as the ports read now, for
// the second the redraw falls in.
function is_fit(ahead: Ahead, moment: Moment): boolean {
	const is_same = ahead.from === moment.state && ahead.key === key_of(moment.setting)

	return is_same && is_in_second(ahead, moment.now_ms)
}

// An ask whose answer nobody may wait on, its failure taken.
async function settled(reply: Promise<DrawReply>): Promise<DrawReply | undefined> {
	try {
		return await reply
	} catch {
		return undefined
	}
}

// A base asked ahead and dropped still sounds the cue its draw took: no later draw takes it again.
async function sound_dropped(ahead: Ahead, ports: BoardPorts): Promise<void> {
	const reply = await settled(ahead.reply)

	if (reply !== undefined && 'cue' in reply && reply.cue !== undefined) ports.cue?.(reply.cue)
}

// The base asked ahead where it is this redraw's; one that is not is dropped.
function taken(asking: Asking, moment: Moment): Ahead | undefined {
	const { ahead } = asking

	asking.ahead = undefined
	if (ahead === undefined || is_fit(ahead, moment)) return ahead
	void sound_dropped(ahead, moment.ports)

	return undefined
}

// The next second's base asked for over the state just drawn, where a worker is up to draw it.
function ask_ahead(asking: Asking, moment: Moment): void {
	if (asking.worker === undefined) return
	const at_ms = boundary_after(moment.ports.now(), SECOND_MS)
	const reply = ask(asking, body_of(moment, at_ms))

	void settled(reply)
	asking.ahead = { at_ms, key: key_of(moment.setting), from: moment.state, reply }
}

// The reply, the redraw's wait for it timed for `--timing` (`run-board-timing.ts` → `took`): no frame
// is drawn while it waits.
async function waited(reply: Promise<DrawReply>): Promise<DrawReply> {
	const start_ms = performance.now()

	try {
		return await reply
	} finally {
		run_board_timing.took({ wait: [performance.now() - start_ms] })
	}
}

function answer_of(reply: DrawReply): DrawAnswer {
	if ('view' in reply) return reply

	throw new Error(SKIPPED)
}

function hit(ports: BoardPorts, answer: DrawAnswer): void {
	if (answer.hits !== undefined && ports.hits !== undefined) ports.hits.current = answer.hits
}

function look_ports(ports: BoardPorts, answer: DrawAnswer): BoardPorts {
	return answer.written?.look === 'plain' ? (ports.plain_ports ?? ports) : ports
}

// The answer applied in the order the board's own draw applies it: the cue, the click spans, the base.
function applied(moment: Moment, answer: DrawAnswer): BoardState {
	const { ports, state } = moment

	run_board_timing.took(answer.draws)

	return run_board_timing.drawn(ports, 'base', () => {
		if (answer.cue !== undefined) ports.cue?.(answer.cue)
		hit(ports, answer)
		if (answer.written !== undefined) look_ports(ports, answer).write(answer.written.text)

		return { ...state, ...answer.view }
	})
}

// A base drawn here over the same projection of the round, a posted round through the halves of the
// tick the worker draws with (`run-board-tick-shown.ts`): the redraw that has no base drawn ahead — the
// first, and the one right after a fold, a resize or a switch of look — so it shows the new screen as
// soon as before, never waiting on a worker busy with its reads. A round no worker posted data with —
// one that died before its first — is stepped here and drawn, as the board always drew it. Its cue is
// never sounded here: the worker's next base takes it from the worker's own round and sounds it, once.
async function drawn_here(asking: Asking, moment: Moment, pace: Pace): Promise<BoardState> {
	const { ports } = moment

	asking.relay ??= run_board_wire_terminal.relayed(ports.gather)

	return await run_board_tick.tick(
		moment.state,
		{ ...ports, gather: asking.relay, cue: undefined },
		pace,
	)
}

// The base asked ahead applied, the redraw's wait for it timed.
async function drawn_ahead(moment: Moment, ahead: Ahead, pace: Pace): Promise<BoardState> {
	await moment.ports.gather(pace)
	const reply = await waited(ahead.reply)

	return applied(moment, answer_of(reply))
}

async function remote_tick(
	asking: Asking,
	state: BoardState,
	ports: BoardPorts,
	pace: Pace = 'background',
): Promise<BoardState> {
	const moment = { state, ports, setting: setting_of(ports), now_ms: ports.now() }
	const ahead = taken(asking, moment)
	const next =
		ahead === undefined
			? await drawn_here(asking, moment, pace)
			: await drawn_ahead(moment, ahead, pace)

	ask_ahead(asking, { ...moment, state: next })

	return next
}

// The live board's spawn, each worker it starts asked to draw, and the redraw that asks it.
function remote(spawn: Spawn): { spawn: Spawn; tick: Tick } {
	const asking: Asking = {
		worker: undefined,
		count: 0,
		waiting: new Map(),
		ahead: undefined,
		relay: undefined,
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
