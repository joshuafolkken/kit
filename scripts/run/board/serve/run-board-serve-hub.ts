import { poll } from '#scripts/lib/poll'
import { run_board_layer } from '#scripts/run/board/run-board-layer'
import { run_board_spin } from '#scripts/run/board/run-board-spin'
import type { BoardGather, BoardPorts } from '#scripts/run/board/run-board-state'

// joshuafolkken/kit#9182: the one round a served board reads. The server's worker thread hands it over
// once a second, whatever the number of browsers, so GitHub is asked no more for ten of them than for
// none, and every listener is told it as read — the cue with it (`run-board-serve-wire.ts` sends it to
// the browsers, each of which sounds it under its own switch). Nothing of any browser is kept here.

type SharedPorts = Pick<BoardPorts, 'gather' | 'now'>

// Told of a read that threw.
type Failed = (cause: unknown) => void

interface Shared {
	// Reads a round on each second of the server's clock until the process ends; never resolves.
	pump: (failed?: Failed) => Promise<void>
	// Told after each round is read, with the round as read, cue and all — none where the read threw.
	listen: (on_round: OnRound) => void
}

type OnRound = (round: BoardGather | undefined) => Promise<void>

// The round the last read took; none after a read that threw.
interface LastRead {
	round: BoardGather | undefined
}

interface SharedState {
	listeners: Array<OnRound>
	last: LastRead
}

async function step(state: SharedState, ports: SharedPorts): Promise<void> {
	state.last.round = await ports.gather('background')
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

function shared_of(ports: SharedPorts): Shared {
	const state: SharedState = { listeners: [], last: { round: undefined } }

	return {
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
