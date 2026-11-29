import { poll } from '#scripts/lib/poll'
import { run_board_layer } from './run-board-layer'
import type { CueName } from './run-board-sound-cues'
import { run_board_spin } from './run-board-spin'
import type { BoardGather, BoardPorts } from './run-board-state'

// joshuafolkken/kit#9182: what the views of a served board share. Every browser has a view of its own
// (`run-board-serve-view.ts`) — its size, theme and folds — and all of them draw the one round the
// server's worker thread hands over: the round is read here once a second, whatever the number of
// browsers, so GitHub is asked no more for ten of them than for none.
//
// A round's cue is handed to every view once: each sounds it in its own browser, under its own switch
// (`run-board-serve-sound.ts`). Nothing sounds on the server's machine, and with no browser open a cue
// is heard by no one — a board on a terminal is what sounds here.

type SharedPorts = Pick<BoardPorts, 'gather' | 'now'>

// Told of a read that threw.
type Failed = (cause: unknown) => void

// A view as the views are told apart: any object of its own.
type Seat = object

interface Shared {
	// The last round read, the first one waited for; a cue rides on each view's read once.
	read: (view: Seat) => Promise<BoardGather>
	// Reads a round on each second of the server's clock until the process ends; never resolves.
	pump: (failed?: Failed) => Promise<void>
	// Told after each round is read, with the round as read, cue and all — none where the read threw
	// (joshuafolkken/kit#9182: `run-board-serve-wire.ts` sends it to the drawing browsers then).
	listen: (on_round: OnRound) => void
}

type OnRound = (round: BoardGather | undefined) => Promise<void>

// The round the last read took, before its cue was kept apart; none after a read that threw.
interface LastRead {
	round: BoardGather | undefined
}

// The last cue a round carried and the count of the round that did.
interface Cued {
	name: CueName
	round: number
}

// `heard` is the round each view has read up to: a cue of a later round is new to it.
interface SharedState {
	latest: BoardGather | undefined
	waiting: Array<(read: BoardGather) => void>
	round: number
	cue: Cued | undefined
	heard: WeakMap<Seat, number>
	listeners: Array<OnRound>
	last: LastRead
}

function without_cue(round: BoardGather): BoardGather {
	if (round.display?.cue === undefined) return round

	return { ...round, display: { ...round.display, cue: undefined } }
}

// The round as `view` draws it: with the cue of a round it has not read yet. A view's first read
// carries none — the cue of a round before it joined is not its to sound.
function round_for(state: SharedState, view: Seat, round: BoardGather): BoardGather {
	const heard = state.heard.get(view) ?? state.round
	const { cue } = state

	state.heard.set(view, state.round)
	if (cue === undefined || cue.round <= heard || round.display === undefined) return round

	return { ...round, display: { ...round.display, cue: cue.name } }
}

// One round read, counted, its cue kept apart for the views, and handed to every view waiting on the
// first.
async function step(state: SharedState, ports: SharedPorts): Promise<void> {
	const round = await ports.gather('background')
	const name = round.display?.cue

	state.last.round = round
	state.round += 1
	if (name !== undefined) state.cue = { name, round: state.round }
	state.latest = without_cue(round)
	for (const resolve of state.waiting.splice(0)) resolve(state.latest)
}

// `work` run; what throws is told to `failed`.
async function surviving(work: () => Promise<void>, failed?: Failed): Promise<void> {
	try {
		await work()
	} catch (error) {
		failed?.(error)
	}
}

// One round read and every listener told.
async function told(state: SharedState, ports: SharedPorts, failed?: Failed): Promise<void> {
	state.last.round = undefined
	await surviving(async () => {
		await step(state, ports)
	}, failed)
	const { round } = state.last

	await Promise.all(
		state.listeners.map(async (listener) => {
			await surviving(async () => {
				await listener(round)
			}, failed)
		}),
	)
}

// The wait to the next second of the server's clock, so the clocks a round draws turn on the second.
async function to_second(ports: SharedPorts): Promise<void> {
	const now_ms = ports.now()

	await poll.sleep(run_board_layer.boundary_after(now_ms, run_board_spin.REDRAW_MS) - now_ms)
}

// A read that throws is told and read again the next second, as a redraw that throws is drawn past
// (`run-board-live.ts` → `surviving`).
async function pump(state: SharedState, ports: SharedPorts, failed?: Failed): Promise<void> {
	await poll.wait_for(
		async () => {
			await told(state, ports, failed)
		},
		{
			interval_ms: run_board_spin.REDRAW_MS,
			sleeper: async () => {
				await to_second(ports)
			},
		},
	)
}

async function latest_of(state: SharedState): Promise<BoardGather> {
	if (state.latest !== undefined) return state.latest

	return await new Promise((resolve) => {
		state.waiting.push(resolve)
	})
}

function shared_of(ports: SharedPorts): Shared {
	const state: SharedState = {
		latest: undefined,
		waiting: [],
		round: 0,
		cue: undefined,
		heard: new WeakMap(),
		listeners: [],
		last: { round: undefined },
	}

	return {
		read: async (view) => round_for(state, view, await latest_of(state)),
		pump: async (failed) => {
			await pump(state, ports, failed)
		},
		listen: (on_round) => {
			state.listeners.push(on_round)
		},
	}
}

const run_board_serve_hub = { shared_of }

export { run_board_serve_hub }
export type { Shared }
