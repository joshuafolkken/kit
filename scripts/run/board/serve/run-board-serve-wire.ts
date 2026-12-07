import { home_tilde } from '#scripts/lib/home-tilde'
import type { SectionKey } from '#scripts/run/board/run-board-fit'
import type { BoardGather, BoardPorts } from '#scripts/run/board/run-board-state'
import type { Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import type { Fields } from '#scripts/run/board/wire/run-board-wire-diff'
import { run_board_wire_message, type Launch } from '#scripts/run/board/wire/run-board-wire-message'
import {
	run_board_wire_relay,
	type CueCount,
	type Sender,
} from '#scripts/run/board/wire/run-board-wire-relay'

// joshuafolkken/kit#9182: a served board's rounds sent to the browsers that draw the board themselves.
// Each round the server reads is projected once (`run-board-wire.ts`) and diffed once against the
// last (`run-board-wire-diff.ts`); what changed goes to every browser in one message, the same text
// for each, and a round that changed nothing sends nothing. A browser joining is sent the round as it
// stands. The server keeps the sockets and one previous projection, nothing of any browser.

// One browser's socket, as the rounds are sent to it; `send_last` resolves once its text has left —
// or could not leave — so a stopping server exits after it.
interface Viewer {
	send: (text: string) => void
	send_last: (text: string) => Promise<void>
}

// What the server holds: the sockets drawing, the cue count, the one projection last said with its
// count, and what the launch says — nothing of any one viewer.
interface WiredState {
	viewers: Set<Viewer>
	count: CueCount
	sender: Sender
	launch: Launch
}

interface Wired {
	join: (viewer: Viewer) => void
	leave: (viewer: Viewer) => void
	round: (round: BoardGather) => void
	// The server stopping cleanly: `stop` said to every viewer, resolved once it has left for each.
	stop: () => Promise<void>
}

type Store = NonNullable<BoardPorts['keys']>['store']

function folded_kept(store: Store): Array<SectionKey> {
	return [...(store?.load() ?? [])]
}

function sound_kept(store: Store): boolean {
	return store?.load_sound?.() ?? true
}

// What the launch says a browser starts from where it kept nothing: its theme, icons, sound switch and
// folds — the server's own store's.
function launch_of(board: BoardPorts, theme: Theme | undefined): Launch {
	const store = board.keys?.store

	return {
		theme: theme ?? '',
		icons: board.icons,
		sound: sound_kept(store),
		folded: folded_kept(store),
	}
}

// One change per round that changed anything: what differs from the last projection, counted, the
// same text to every viewer; a round that changed nothing sends nothing.
function round(state: WiredState, gathered: BoardGather): void {
	const wire = run_board_wire_relay.projected(state.count, gathered, home_tilde.mask)
	const text = run_board_wire_relay.change_of(state.sender, wire)

	if (text === undefined) return
	for (const viewer of state.viewers) viewer.send(text)
}

// A joiner is sent the round as it stands and the count it is at, between two rounds — this runs on
// the server's one thread — so the next change it is sent applies to exactly that round. A socket that
// says `draw` again is drawing already and is sent nothing more.
function join(state: WiredState, viewer: Viewer): void {
	if (state.viewers.has(viewer)) return
	const { previous, seq } = state.sender
	const standing = previous as Fields | undefined

	state.viewers.add(viewer)
	viewer.send(run_board_wire_message.hello_text({ seq, launch: state.launch }, standing))
}

// The same `stop` to every viewer, the server's last message, waited for until it has left each.
async function stop(state: WiredState): Promise<void> {
	const text = run_board_wire_message.stop_text()

	await Promise.all(
		[...state.viewers].map(async (viewer) => {
			await viewer.send_last(text)
		}),
	)
}

function wired_of(board: BoardPorts, theme: Theme | undefined): Wired {
	const state: WiredState = {
		viewers: new Set(),
		count: run_board_wire_relay.count_of(),
		sender: run_board_wire_relay.sender_of(),
		launch: launch_of(board, theme),
	}

	return {
		join: (viewer) => {
			join(state, viewer)
		},
		leave: (viewer) => {
			state.viewers.delete(viewer)
		},
		round: (gathered) => {
			round(state, gathered)
		},
		stop: async () => {
			await stop(state)
		},
	}
}

const run_board_serve_wire = { launch_of, wired_of }

export { run_board_serve_wire }
export type { Viewer, Wired }
