import { home_tilde } from '#scripts/lib/home-tilde'
import type { SectionKey } from './run-board-fit'
import type { Viewer } from './run-board-serve-view'
import type { BoardGather, BoardPorts } from './run-board-state'
import type { Theme } from './run-board-theme-defs'
import type { WireRound } from './run-board-wire'
import { run_board_wire_codec } from './run-board-wire-codec'
import { run_board_wire_message, type Hello, type Launch } from './run-board-wire-message'
import { run_board_wire_relay, type CueCount } from './run-board-wire-relay'

// joshuafolkken/kit#9182: a served board's rounds sent to the browsers that draw the board themselves.
// Each round the server reads is projected once (`run-board-wire.ts`) and its two parts encoded once;
// a part that changed goes to every browser in one message, the same text for each, and a round that
// changed nothing sends nothing. A browser joining is sent the round as it stands. The server keeps
// the sockets and nothing of any browser beyond them.

const { encode } = run_board_wire_codec
const { HELLO_KIND, ROUND_KIND, WIRE_VERSION } = run_board_wire_message

type Part = keyof WireRound

// What the server holds: the sockets drawing, the cue count, the round's parts as last sent and their
// texts, and what the launch says.
interface WiredState {
	viewers: Set<Viewer>
	count: CueCount
	parts: Partial<WireRound>
	texts: Partial<Record<Part, string>>
	launch: Launch
}

interface Wired {
	join: (viewer: Viewer) => void
	leave: (viewer: Viewer) => void
	round: (round: BoardGather) => void
}

type Store = NonNullable<BoardPorts['keys']>['store']

function folded_kept(store: Store): Array<SectionKey> {
	return [...(store?.load() ?? [])]
}

function sound_kept(store: Store): boolean {
	return store?.load_sound?.() ?? true
}

// What the launch says a browser starts from where it kept nothing: its theme, icons, sound switch and
// folds — the server's own store's, as a served view starts from them.
function launch_of(board: BoardPorts, theme: Theme | undefined): Launch {
	const store = board.keys?.store

	return {
		theme: theme ?? '',
		icons: board.icons,
		sound: sound_kept(store),
		folded: folded_kept(store),
	}
}

// The parts of `wire` whose text differs from the last sent, kept as sent.
function changed(state: WiredState, wire: WireRound): Partial<WireRound> {
	const fast = encode(wire.fast)
	const slow = encode(wire.slow)
	const is_fast = fast !== state.texts.fast
	const is_slow = slow !== state.texts.slow

	state.texts = { fast, slow }
	state.parts = wire

	return { ...(is_fast && { fast: wire.fast }), ...(is_slow && { slow: wire.slow }) }
}

function round(state: WiredState, gathered: BoardGather): void {
	const wire = run_board_wire_relay.projected(state.count, gathered, home_tilde.mask)
	const parts = changed(state, wire)

	if (parts.fast === undefined && parts.slow === undefined) return
	const text = encode({ type: ROUND_KIND, ...parts })

	for (const viewer of state.viewers) viewer.send(text)
}

function join(state: WiredState, viewer: Viewer): void {
	const hello: Hello = { type: HELLO_KIND, version: WIRE_VERSION, ...state.launch, ...state.parts }

	state.viewers.add(viewer)
	viewer.send(encode(hello))
}

function wired_of(board: BoardPorts, theme: Theme | undefined): Wired {
	const state: WiredState = {
		viewers: new Set(),
		count: run_board_wire_relay.count_of(),
		parts: {},
		texts: {},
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
	}
}

const run_board_serve_wire = { launch_of, wired_of }

export { run_board_serve_wire }
export type { Wired }
