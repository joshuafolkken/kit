import { run_board_live } from './run-board-live'
import type { Theme } from './run-board-theme-defs'
import { run_board_theme_run } from './run-board-theme-run'
import { run_board_web_audio } from './run-board-web-audio'
import { run_board_web_ports, type Page, type Pressed, type WebBoard } from './run-board-web-ports'
import { run_board_web_round, type WebRound } from './run-board-web-round'
import { run_board_web_store } from './run-board-web-store'
import { run_board_wire_codec } from './run-board-wire-codec'
import {
	run_board_wire_message,
	type Hello,
	type Pong,
	type RoundMessage,
} from './run-board-wire-message'

// joshuafolkken/kit#9182: the entry of the browser bundle (`scripts/build/build-board-web.ts`): the live
// board drawn in the page as a terminal draws it (`run-board-live.ts` → `watch`), from the rounds its
// server sends (`run-board-web-round.ts`) — every setting, fold, theme and sound the page's own. The
// page calls `start` once its splash is passed — the gesture that unlocks the audio — and hands its
// buttons' presses to `press` and its pings to `send`. The socket says `draw` as it opens and nothing
// more; the board starts on the server's first `hello`, and a socket that closes is opened again a
// second later, the board drawing its last round meanwhile.

const RETRY_MS = 1000
const BOARD_GLOBAL = 'josh_run_board'
const { DRAW_KIND, HELLO_KIND, PONG_KIND, ROUND_KIND, is_said } = run_board_wire_message

interface Session {
	page: Page | undefined
	board: WebBoard | undefined
	rounds: WebRound
	pressed: Pressed
	// The board's loop ended by a throw: the notice saying so stays over any reconnect.
	is_stopped: boolean
}

// A press of the page's buttons (`run-board-serve-controls.ts`).
interface Press {
	type: string
	value?: string | undefined
}

const sockets: { socket: WebSocket | undefined } = { socket: undefined }

function send_on(message: unknown): void {
	const { socket } = sockets

	if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}

const session: Session = {
	page: undefined,
	board: undefined,
	rounds: run_board_web_round.web_round_of(),
	pressed: { flip: undefined, show: undefined, toggle: undefined },
	is_stopped: false,
}

function failed(cause: unknown): void {
	console.error('run:board', cause)
}

// The board's loop ended by a throw: said in the console with its stack and on the page's notice bar,
// which stays until a reload, as a terminal board leaves with the stack — never a blank screen alone.
async function watched(board: WebBoard, theme: Theme | undefined): Promise<void> {
	try {
		await run_board_live.watch(run_board_web_ports.ports_of(board, theme), theme, failed)
	} catch (error) {
		failed(error)
		session.is_stopped = true
		board.page.stopped(error instanceof Error ? error.message : String(error))
	}
}

// The board started on the server's `hello`, once.
function started(page: Page, hello: Hello): void {
	if (session.board !== undefined) return
	const board = { page, hello, rounds: session.rounds, pressed: session.pressed }
	const theme = run_board_web_store.launch_theme(page.store, hello)
	const is_sound_on = run_board_web_store.sound_of(page.store, hello)

	session.board = board
	page.state({ theme: theme ?? '', demo: false, sound: is_sound_on })
	void watched(board, theme)
}

// Which parts a message touches: a hello both, a change those its ops' paths start in.
function parts_of(message: Hello | RoundMessage): { fast: boolean; slow: boolean } {
	if (message.type === HELLO_KIND) return { fast: true, slow: true }
	const heads = new Set(message.ops.map(([path]) => path[0] ?? 'whole'))

	return {
		fast: heads.has('fast') || heads.has('whole'),
		slow: heads.has('slow') || heads.has('whole'),
	}
}

// A message taken; a change that missed one before it closes the socket, which opens again for a whole
// round.
function round_in(page: Page, message: Hello | RoundMessage, bytes: number): void {
	page.stats?.round(bytes, parts_of(message))
	if (!session.rounds.take(message)) sockets.socket?.close()
}

// One message of the server's: its hello, a round, or the answer to a ping.
function received(page: Page, text: string): void {
	const message = run_board_wire_codec.decode(text)

	if (is_said<Hello>(message, HELLO_KIND)) {
		round_in(page, message, text.length)
		started(page, message)
	}

	if (is_said<RoundMessage>(message, ROUND_KIND)) round_in(page, message, text.length)
	if (is_said<Pong>(message, PONG_KIND)) page.stats?.pong(message.at)
}

// The connection's notice, unless the board stopped: that one stays until a reload.
function noticed(page: Page, is_shown: boolean): void {
	if (!session.is_stopped) page.notice(is_shown)
}

function connect(page: Page): void {
	const socket = new WebSocket(page.socket_url)

	sockets.socket = socket
	socket.addEventListener('open', () => {
		noticed(page, false)
		send_on({ type: DRAW_KIND })
	})
	socket.addEventListener('message', (event) => {
		if (typeof event.data === 'string') received(page, event.data)
	})
	socket.addEventListener('close', () => {
		noticed(page, true)
		setTimeout(() => {
			connect(page)
		}, RETRY_MS)
	})
}

function start(page: Page): void {
	if (session.page !== undefined) return
	session.page = page
	connect(page)
}

// A theme a button picked, shown; a value the board does not know is dropped.
function shown(value: string | undefined): void {
	const theme = run_board_theme_run.THEME_VALUES.find((known) => known === value)

	if (theme !== undefined) session.pressed.show?.(theme)
}

// The page's buttons, worked as the board's keys work them (`run-board-keys.ts` → `Controls`).
const PRESSES: ReadonlyMap<string, (message: Press) => void> = new Map([
	['flip', () => session.pressed.flip?.()],
	['demo', () => session.pressed.toggle?.()],
	[
		'theme',
		(message: Press) => {
			shown(message.value)
		},
	],
])

function press(message: Press): void {
	PRESSES.get(message.type)?.(message)
}

// A resize is read off the page's terminal at the next redraw (`BoardPorts.size`), as a terminal's pane
// is; the page still calls this, which asks nothing of the server.
function resized(): void {
	// nothing to say: no setting leaves the page
}

const run_board_web_main = { audio: run_board_web_audio, press, resized, send: send_on, start }

Reflect.set(globalThis, BOARD_GLOBAL, run_board_web_main)
