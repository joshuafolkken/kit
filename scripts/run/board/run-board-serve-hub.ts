import { poll } from '#scripts/lib/poll'
import { run_board_spin } from './run-board-spin'
import type { BoardGather, BoardPorts } from './run-board-state'

// joshuafolkken/kit#9182: what the views of a served board share. Every browser has a view of its own
// (`run-board-serve-view.ts`) — its size, theme and folds — and all of them draw the one round the
// server's worker thread hands over: the round is read here once a second, whatever the number of
// browsers, so GitHub is asked no more for ten of them than for none.
//
// The sound is the server's too, never a view's: a cue is sounded once here as its round is read — with
// no browser open as well, since the machine that sounds it is this one — and a view is handed the
// round without it. The switch is the launch's (`--sound`, else the saved one); a browser's `s` flips it
// for the server until it ends, saved nowhere.

// The part of the server's ports the round is read and its cue sounded through.
type SharedPorts = Pick<BoardPorts, 'gather' | 'cue' | 'keys'>

// Told of a read that threw.
type Failed = (cause: unknown) => void

interface Shared {
	// The last round read, its cue taken; the first one waited for.
	read: () => Promise<BoardGather>
	sound: () => boolean
	set_sound: (is_on: boolean) => void
	// Reads a round each second until the process ends; never resolves.
	pump: (failed?: Failed) => Promise<void>
}

interface SharedState {
	latest: BoardGather | undefined
	waiting: Array<(read: BoardGather) => void>
	is_sound_on: boolean
}

// The round as a view draws it: the cue is the server's.
function without_cue(round: BoardGather): BoardGather {
	if (round.display?.cue === undefined) return round

	return { ...round, display: { ...round.display, cue: undefined } }
}

// The round's cue sounded while the switch is on.
function sound_cue(state: SharedState, ports: SharedPorts, round: BoardGather): void {
	const cue = round.display?.cue

	if (cue !== undefined && state.is_sound_on) ports.cue?.(cue)
}

// One round read: its cue sounded, and the round handed to every view waiting on the first.
async function step(state: SharedState, ports: SharedPorts): Promise<void> {
	const round = await ports.gather('background')

	sound_cue(state, ports, round)
	state.latest = without_cue(round)
	for (const resolve of state.waiting.splice(0)) resolve(state.latest)
}

// A read that throws is told and read again the next second, as a redraw that throws is drawn past
// (`run-board-live.ts` → `surviving`).
async function pump(state: SharedState, ports: SharedPorts, failed?: Failed): Promise<void> {
	await poll.wait_for(
		async () => {
			try {
				await step(state, ports)
			} catch (error) {
				failed?.(error)
			}
		},
		{ interval_ms: run_board_spin.REDRAW_MS },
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
		is_sound_on: ports.keys?.store?.load_sound?.() ?? true,
	}

	return {
		read: async () => await latest_of(state),
		sound: () => state.is_sound_on,
		set_sound: (is_on) => {
			state.is_sound_on = is_on
		},
		pump: async (failed) => {
			await pump(state, ports, failed)
		},
	}
}

const run_board_serve_hub = { shared_of }

export { run_board_serve_hub }
export type { Shared }
