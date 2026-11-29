import { poll } from '#scripts/lib/poll'
import type { CueName } from './run-board-sound-cues'
import { run_board_spin } from './run-board-spin'
import type { BoardGather, BoardPorts } from './run-board-state'

// joshuafolkken/kit#9182: what the views of a served board share. Every browser has a view of its own
// (`run-board-serve-view.ts`) — its size, theme and folds — and all of them draw the one round the
// server's worker thread hands over: the round is read here once a second, whatever the number of
// browsers, so GitHub is asked no more for ten of them than for none.
//
// The sound is one too, played on this machine: of all the views only the speaker's sounds play — the
// view last typed on, else the oldest open — so a key sounds once, in the theme of the view it was
// typed on, and the trill, a theme's score and a cue sound once however many browsers watch, in the
// speaker's theme. A round's cue rides on the speaker's read alone; with no browser open it is sounded
// here. The switch is the launch's (`--sound`, else the saved one); a browser's `s` flips it for the
// server until it ends, saved nowhere.

// The part of the server's ports the round is read and its cue sounded through.
type SharedPorts = Pick<BoardPorts, 'gather' | 'cue' | 'keys'>

// Told of a read that threw.
type Failed = (cause: unknown) => void

// A view as the views are told apart: any object of its own.
type Seat = object

interface Shared {
	// The last round read, the first one waited for. Its cue rides only on the speaker's read, once.
	read: (view?: Seat) => Promise<BoardGather>
	sound: () => boolean
	set_sound: (is_on: boolean) => void
	// The view open from here on; the function returned closes it.
	join: (view: Seat) => () => void
	// The view typed on: the speaker from here on.
	speak: (view: Seat) => void
	// Whether the view's sounds play: it is the speaker, and the switch is on.
	is_heard: (view: Seat) => boolean
	// Reads a round each second until the process ends; never resolves.
	pump: (failed?: Failed) => Promise<void>
}

// `views` in the order they opened; `typed` the view last typed on; `cue` a round's cue no one has
// sounded yet.
interface SharedState {
	latest: BoardGather | undefined
	waiting: Array<(read: BoardGather) => void>
	is_sound_on: boolean
	views: Set<Seat>
	typed: Seat | undefined
	cue: CueName | undefined
}

// The round as a view draws it: the cue is the server's.
function without_cue(round: BoardGather): BoardGather {
	if (round.display?.cue === undefined) return round

	return { ...round, display: { ...round.display, cue: undefined } }
}

// The round's cue sounded while the switch is on.
function sound_cue(state: SharedState, ports: SharedPorts): void {
	const { cue } = state

	state.cue = undefined
	if (cue !== undefined && state.is_sound_on) ports.cue?.(cue)
}

// The one view whose sounds play: the one last typed on while it is open, else the oldest open.
function speaker_of(state: SharedState): Seat | undefined {
	if (state.typed !== undefined && state.views.has(state.typed)) return state.typed
	const [oldest] = state.views

	return oldest
}

// The round as `view` draws it: the speaker's carries the cue waiting, which its board sounds as a
// terminal's does — or leaves to its theme's own score.
function round_for(state: SharedState, view: Seat | undefined, round: BoardGather): BoardGather {
	const { cue } = state
	const is_speaker = view !== undefined && view === speaker_of(state)

	if (!is_speaker || cue === undefined || round.display === undefined) return round
	state.cue = undefined

	return { ...round, display: { ...round.display, cue } }
}

// One round read and handed to every view waiting on the first. Its cue waits for the speaker's next
// redraw; with no view open it is sounded here.
async function step(state: SharedState, ports: SharedPorts): Promise<void> {
	const round = await ports.gather('background')

	state.cue = round.display?.cue ?? state.cue
	if (state.views.size === 0) sound_cue(state, ports)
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

// The views told apart: who is open, who was typed on and who is heard.
function seats_of(state: SharedState): Pick<Shared, 'join' | 'speak' | 'is_heard'> {
	return {
		join: (view) => {
			state.views.add(view)

			return () => state.views.delete(view)
		},
		speak: (view) => {
			state.typed = view
		},
		is_heard: (view) => state.is_sound_on && view === speaker_of(state),
	}
}

function shared_of(ports: SharedPorts): Shared {
	const state: SharedState = {
		latest: undefined,
		waiting: [],
		is_sound_on: ports.keys?.store?.load_sound?.() ?? true,
		views: new Set(),
		typed: undefined,
		cue: undefined,
	}

	return {
		...seats_of(state),
		read: async (view) => round_for(state, view, await latest_of(state)),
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
