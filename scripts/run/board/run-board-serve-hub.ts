import type { TerminalSize } from './run-board-fit'

// joshuafolkken/kit#9182: what a served board writes, handed to every browser watching it. The bytes
// are the terminal's own — only the cells that changed — so a viewer starts from a whole frame the
// board itself draws: a viewer that joined waits, the frame loop asks `whole_frame_due` before its
// next frame and draws that one whole (`run-board-frame-loop.ts`), and the viewer is sent the size,
// the bytes that enter the board's screen and then that frame. Every other viewer gets the same whole
// frame, inside its one synchronized write.
//
// No viewer holds the frame loop: one whose socket has more queued than `MAX_QUEUED_BYTES` is sent
// nothing until the queue empties, then starts again as a viewer that joined. A viewer that left is
// sent nothing. The board is as large as the last size a browser sent.

// A control message as text, or the board's bytes.
type Message = string | Uint8Array

// One browser: `queued` is the bytes its socket has taken and not yet sent.
interface Viewer {
	send: (message: Message) => void
	queued: () => number
}

// `waiting`: joined, sent nothing yet. `due`: the frame loop was told, so the next write is the whole
// frame it starts from. `live`: sent every write. `behind`: its socket fell behind, sent nothing.
type Stage = 'waiting' | 'due' | 'live' | 'behind'

interface Seat {
	viewer: Viewer
	stage: Stage
}

// `enter` is the bytes the board wrote once as it took its screen, which a viewer starts with.
interface HubState {
	enter: Uint8Array
	seats: Set<Seat>
	size: TerminalSize
	listeners: Array<(chunk: string) => void>
}

interface Hub {
	write: (bytes: string) => void
	// The frame loop's question before each frame (`BoardPorts.whole_frame_due`).
	whole_frame_due: () => boolean
	size: () => TerminalSize
	resize: (size: TerminalSize) => void
	// Seats the viewer; the function returned takes it away.
	join: (viewer: Viewer) => () => void
	key: (chunk: string) => void
	listen: (on_data: (chunk: string) => void) => void
	mute: () => void
}

const KIBIBYTE = 1024
const MAX_QUEUED_BYTES = KIBIBYTE * KIBIBYTE
// The one control message: the size the board is drawn at from here on.
const SIZE_KIND = 'size' as const
const ENCODER = new TextEncoder()

function sized(size: TerminalSize): string {
	return JSON.stringify({ type: SIZE_KIND, columns: size.columns, rows: size.rows })
}

// A live viewer over the limit is behind; a behind one whose socket has sent everything waits for a
// whole frame, as one that joined.
function watch_queue(seat: Seat): void {
	const queued = seat.viewer.queued()

	if (seat.stage === 'live' && queued > MAX_QUEUED_BYTES) seat.stage = 'behind'
	else if (queued === 0 && seat.stage === 'behind') seat.stage = 'waiting'
}

// Every waiting viewer is due the frame about to be written; whether any was.
function whole_frame_due(state: HubState): boolean {
	let is_due = false

	for (const seat of state.seats) {
		watch_queue(seat)
		if (seat.stage !== 'waiting') continue
		seat.stage = 'due'
		is_due = true
	}

	return is_due
}

// A due viewer starts here: the board's size and screen, then — as a live one — the write itself.
function begin(state: HubState, seat: Seat): void {
	seat.viewer.send(sized(state.size))
	seat.viewer.send(state.enter)
	seat.stage = 'live'
}

function deliver(state: HubState, seat: Seat, payload: Uint8Array): void {
	if (seat.stage === 'due') begin(state, seat)
	else watch_queue(seat)
	if (seat.stage === 'live') seat.viewer.send(payload)
}

function write(state: HubState, bytes: string): void {
	if (state.seats.size === 0) return
	const payload = ENCODER.encode(bytes)

	for (const seat of state.seats) deliver(state, seat, payload)
}

// A viewer not yet live is told the size as it starts.
function resize(state: HubState, size: TerminalSize): void {
	const message = sized(size)

	state.size = size
	for (const seat of state.seats) if (seat.stage === 'live') seat.viewer.send(message)
}

function join(state: HubState, viewer: Viewer): () => void {
	const seat: Seat = { viewer, stage: 'waiting' }

	state.seats.add(seat)

	return () => {
		state.seats.delete(seat)
	}
}

function hub_of(enter: string, size: TerminalSize): Hub {
	const state: HubState = { enter: ENCODER.encode(enter), seats: new Set(), size, listeners: [] }

	return {
		write: (bytes) => {
			write(state, bytes)
		},
		whole_frame_due: () => whole_frame_due(state),
		size: () => state.size,
		resize: (next) => {
			resize(state, next)
		},
		join: (viewer) => join(state, viewer),
		key: (chunk) => {
			for (const listener of state.listeners) listener(chunk)
		},
		listen: (on_data) => {
			state.listeners.push(on_data)
		},
		mute: () => {
			state.listeners.length = 0
		},
	}
}

const run_board_serve_hub = { MAX_QUEUED_BYTES, SIZE_KIND, hub_of }

export { run_board_serve_hub }
export type { Hub, Message, Viewer }
