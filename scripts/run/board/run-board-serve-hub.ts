import type { TerminalSize } from './run-board-fit'

// joshuafolkken/kit#9182: what a served board writes, handed to every browser watching it. The bytes
// are the terminal's own — only the cells that changed — so each viewer starts from the whole screen,
// read off a mirror terminal that takes every write (`run-board-serve-mirror.ts`).
//
// No viewer holds the frame loop: one whose socket has more queued than `MAX_QUEUED_BYTES` is sent
// nothing until the queue empties, then starts again from the whole screen. A viewer that left is sent
// nothing. The board is as large as the last size a browser sent.

// A control message as text, or the board's bytes.
type Message = string | Uint8Array

// One browser: `queued` is the bytes its socket has taken and not yet sent.
interface Viewer {
	send: (message: Message) => void
	queued: () => number
}

// The whole screen as bytes a terminal of `size` draws it from, whatever it showed before.
interface Snapshot {
	size: TerminalSize
	bytes: string
}

interface Mirror {
	write: (bytes: string) => void
	resize: (size: TerminalSize) => void
	snapshot: () => Promise<Snapshot>
}

// `pending` holds what was written while the viewer's snapshot is read, sent after it; `is_behind`
// marks a viewer whose socket fell behind.
interface Seat {
	viewer: Viewer
	pending: Array<Message> | undefined
	is_behind: boolean
}

interface HubState {
	mirror: Mirror
	seats: Set<Seat>
	size: TerminalSize
	listeners: Array<(chunk: string) => void>
}

interface Hub {
	write: (bytes: string) => void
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

// The whole screen sent to the viewer, then what was written since it was read.
async function resync(state: HubState, seat: Seat): Promise<void> {
	const pending: Array<Message> = []

	seat.pending = pending
	const { size, bytes } = await state.mirror.snapshot()

	seat.pending = undefined
	seat.is_behind = false
	if (!state.seats.has(seat)) return
	seat.viewer.send(sized(size))
	seat.viewer.send(ENCODER.encode(bytes))
	for (const message of pending) seat.viewer.send(message)
}

// A viewer over the limit is behind; once its socket has sent everything it starts again.
function watch_queue(state: HubState, seat: Seat): void {
	if (seat.pending !== undefined) return
	const queued = seat.viewer.queued()

	if (queued > MAX_QUEUED_BYTES) seat.is_behind = true
	else if (queued === 0 && seat.is_behind) void resync(state, seat)
}

function post(seat: Seat, message: Message): void {
	if (seat.pending !== undefined) seat.pending.push(message)
	else if (!seat.is_behind) seat.viewer.send(message)
}

// The viewers first: one that starts again here reads its snapshot from before these bytes, and takes
// them after it.
function write(state: HubState, bytes: string): void {
	if (state.seats.size > 0) {
		const payload = ENCODER.encode(bytes)

		for (const seat of state.seats) {
			watch_queue(state, seat)
			post(seat, payload)
		}
	}

	state.mirror.write(bytes)
}

function resize(state: HubState, size: TerminalSize): void {
	const message = sized(size)

	state.size = size
	state.mirror.resize(size)
	for (const seat of state.seats) post(seat, message)
}

function join(state: HubState, viewer: Viewer): () => void {
	const seat: Seat = { viewer, pending: undefined, is_behind: false }

	state.seats.add(seat)
	void resync(state, seat)

	return () => {
		state.seats.delete(seat)
	}
}

function hub_of(mirror: Mirror, size: TerminalSize): Hub {
	const state: HubState = { mirror, seats: new Set(), size, listeners: [] }

	return {
		write: (bytes) => {
			write(state, bytes)
		},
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
export type { Hub, Message, Mirror, Snapshot, Viewer }
