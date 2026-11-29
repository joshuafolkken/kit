import { json_value } from '#scripts/lib/json-value'
import type { RawData, WebSocket } from 'ws'
import { z } from 'zod'
import { run_board_fold } from './run-board-fold'
import { run_board_frame_loop } from './run-board-frame-loop'
import {
	run_board_serve_view,
	type Seat,
	type Stored,
	type View,
	type Viewer,
	type ViewHost,
} from './run-board-serve-view'
import { run_board_theme_run } from './run-board-theme-run'
import { run_board_wire_codec } from './run-board-wire-codec'
import { run_board_wire_message } from './run-board-wire-message'

// joshuafolkken/kit#9182: one browser's socket seated at a served board. The page's first message is
// the size its window fits with what it kept in its storage — the folds, the theme and the sound
// switch — and the view
// (`run-board-serve-view.ts`) starts on it, so its first frame is already at that size, in that theme
// and with those folds. A page that sends none within `SEAT_WAIT_MS` is drawn as one that kept nothing,
// at the default size. Every later size resizes the view, a key is typed on it, and a ping is answered
// at once with the time it carries, outside the board, so the page's stats can tell the network's part
// of a lag (`run-board-serve-stats.ts`).
//
// What a page says it kept is never trusted: its shape and lengths are bounded, a section or a theme
// this board does not know is dropped, and what is left only ever picks among the board's own values.

const SEAT_WAIT_MS = 2000
// The longest side a browser may ask for, and the longest input taken from one message — a paste or a
// burst of the terminal's own reports fits; the board reads the bytes as they are.
const MAX_SIDE = 1000
const MAX_KEYS = 4096
// The longest name, and the most names, read out of what a page kept.
const MAX_NAME = 32
const MAX_NAMES = 32
// The version of what a page keeps; content of another version is read as nothing kept.
const STORED_VERSION = 1
const PING_KIND = 'ping'
const PONG_KIND = 'pong'
const KEY_KIND = 'key'
// The page's buttons: the sound switch flipped, a theme picked by its value, and demo mode entered or
// left.
const FLIP_KIND = 'flip'
const DEMO_KIND = 'demo'
const THEME_KIND = 'theme'
const NOTHING_STORED: Stored = { folded: undefined, theme: undefined, sound: undefined }
const name = z.string().max(MAX_NAME)
const side = z.number().int().min(1).max(MAX_SIDE)
const stored_schema = z.object({
	version: z.literal(STORED_VERSION),
	folded: z.array(name).max(MAX_NAMES).optional(),
	theme: name.optional(),
	sound: z.boolean().optional(),
})
const message_schema = z.discriminatedUnion('type', [
	z.object({ type: z.literal(KEY_KIND), data: z.string().max(MAX_KEYS) }),
	z.object({
		type: z.literal(run_board_serve_view.SIZE_KIND),
		columns: side,
		rows: side,
		stored: z.unknown().optional(),
	}),
	z.object({ type: z.literal(PING_KIND), at: z.number() }),
	z.object({ type: z.literal(FLIP_KIND) }),
	z.object({ type: z.literal(DEMO_KIND) }),
	z.object({ type: z.literal(THEME_KIND), value: name }),
])
// What a page drawing the board itself says (joshuafolkken/kit#9182): `draw` as it opens, and a ping
// where its page shows `?stats`.
const drawing_schema = z.discriminatedUnion('type', [
	z.object({ type: z.literal(run_board_wire_message.DRAW_KIND) }),
	z.object({ type: z.literal(run_board_wire_message.PING_KIND), at: z.number() }),
])

type Kept = z.infer<typeof stored_schema>

// What a seat holds until its socket closes: its view once it started, and the wait for the page's
// first message.
interface SeatState {
	view: View | undefined
	is_drawing: boolean
	wait: NodeJS.Timeout | undefined
}

// The sections a page kept folded that this board has; none where it kept no folds.
function folded_of(kept: Kept): Stored['folded'] {
	if (kept.folded === undefined) return undefined
	const names = new Set(kept.folded)

	return new Set(run_board_fold.SECTIONS.filter((section) => names.has(section)))
}

// What a page kept, as far as this board knows it; nothing where it is not what a page of this version
// writes.
function stored_of(value: unknown): Stored {
	const kept = stored_schema.safeParse(value)

	if (!kept.success) return NOTHING_STORED
	const theme = run_board_theme_run.THEME_VALUES.find((known) => known === kept.data.theme)

	return { folded: folded_of(kept.data), theme, sound: kept.data.sound }
}

function text_of(data: RawData): string {
	return Buffer.isBuffer(data) ? data.toString('utf8') : ''
}

function viewer_of(socket: WebSocket): Viewer {
	return {
		send: (message) => {
			if (socket.readyState === socket.OPEN) socket.send(message)
		},
		queued: () => socket.bufferedAmount,
		close: () => {
			socket.close()
		},
	}
}

// The view started, once: on the page's first size or as its wait runs out.
function begin(state: SeatState, host: ViewHost, viewer: Viewer, from: Seat): void {
	clearTimeout(state.wait)
	if (!state.is_drawing) state.view ??= run_board_serve_view.open(host, viewer, from)
}

// joshuafolkken/kit#9182: a page that draws the board itself is sent the rounds
// (`run-board-serve-wire.ts`), not seated at a view; a seat whose view already started stays one, and
// a drawing page's ping is answered in the codec it reads.
function to_drawing(
	state: SeatState,
	host: ViewHost,
	viewer: Viewer,
	message: z.infer<typeof drawing_schema>,
): void {
	clearTimeout(state.wait)
	if (state.view !== undefined) return

	if (message.type === run_board_wire_message.PING_KIND) {
		viewer.send(run_board_wire_codec.encode({ type: PONG_KIND, at: message.at }))

		return
	}

	if (!state.is_drawing) host.wired?.join(viewer)
	state.is_drawing = true
}

type BoardMessage = Exclude<z.infer<typeof message_schema>, { type: typeof PING_KIND }>
type SizeMessage = Extract<BoardMessage, { type: typeof run_board_serve_view.SIZE_KIND }>
type ButtonMessage = Exclude<BoardMessage, SizeMessage | { type: typeof KEY_KIND }>

// A key typed before the view started is dropped; the first size starts the view, a later one resizes
// it.
function sized(state: SeatState, message: SizeMessage, start: (seat: Seat) => void): void {
	const size = { rows: message.rows, columns: message.columns }

	if (state.view === undefined) start({ size, stored: stored_of(message.stored) })
	else state.view.resize(size)
}

// A theme the board has, shown; a value it does not know is dropped, as one kept in a browser is.
function themed(view: View | undefined, value: string): void {
	const theme = run_board_theme_run.THEME_VALUES.find((known) => known === value)

	if (theme !== undefined) view?.show_theme(theme)
}

// One of the page's buttons.
function pressed(view: View | undefined, message: ButtonMessage): void {
	if (message.type === THEME_KIND) {
		themed(view, message.value)

		return
	}

	if (message.type === FLIP_KIND) view?.flip_sound()
	else view?.toggle_demo()
}

// A key or a button worked before the view started is dropped.
function to_view(state: SeatState, message: BoardMessage, start: (seat: Seat) => void): void {
	if (message.type === KEY_KIND) {
		state.view?.key(message.data)

		return
	}

	if (message.type === run_board_serve_view.SIZE_KIND) sized(state, message, start)
	else pressed(state.view, message)
}

// A message that is none of a key, a size or a ping is dropped.
function take(state: SeatState, text: string, viewer: Viewer, start: (seat: Seat) => void): void {
	const message = json_value.parse_with(text, message_schema)

	if (message === undefined) return
	if (message.type === PING_KIND) viewer.send(JSON.stringify({ type: PONG_KIND, at: message.at }))
	else to_view(state, message, start)
}

// What a seat's messages are taken with.
interface Hearing {
	host: ViewHost
	viewer: Viewer
	start: (seat: Seat) => void
}

// A drawing page's message, else a view's; a drawing page says nothing else.
function heard(state: SeatState, hearing: Hearing, text: string): void {
	const { host, viewer, start } = hearing
	const drawing = json_value.parse_with(text, drawing_schema)

	if (drawing !== undefined) to_drawing(state, host, viewer, drawing)
	else if (!state.is_drawing) take(state, text, viewer, start)
}

// The socket seated: its view ends with it, and a wait still running is cut.
function seat(host: ViewHost, socket: WebSocket): void {
	const viewer = viewer_of(socket)
	const state: SeatState = { view: undefined, is_drawing: false, wait: undefined }

	function start(from: Seat): void {
		begin(state, host, viewer, from)
	}

	function leave(): void {
		clearTimeout(state.wait)
		state.view?.close()
		host.wired?.leave(viewer)
	}

	state.wait = setTimeout(start, SEAT_WAIT_MS, {
		size: run_board_frame_loop.DEFAULT_SIZE,
		stored: NOTHING_STORED,
	})
	socket.on('message', (data) => {
		heard(state, { host, viewer, start }, text_of(data))
	})
	socket.on('close', leave)
	socket.on('error', leave)
}

const run_board_serve_seat = { SEAT_WAIT_MS, STORED_VERSION, seat, stored_of, take }

export { run_board_serve_seat }
export type { SeatState }
