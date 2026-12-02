import { run_board_live } from './run-board-live'
import { run_board_screen } from './run-board-screen'
import type { Theme } from './run-board-theme-defs'
import { run_board_theme_run } from './run-board-theme-run'
import { run_board_web_audio } from './run-board-web-audio'
import { run_board_web_held } from './run-board-web-held'
import { run_board_web_ports, type Page, type Pressed, type WebBoard } from './run-board-web-ports'
import { run_board_web_round, type WebRound } from './run-board-web-round'
import { run_board_sound_store } from './run-board-web-sound-store'
import { run_board_web_store } from './run-board-web-store'
import { run_board_web_widths } from './run-board-web-widths'
import {
	run_board_wire_message,
	type Change,
	type Hello,
	type Pong,
	type Stop,
} from './run-board-wire-message'
import { run_board_wire_names } from './run-board-wire-names'

// joshuafolkken/kit#9182: the entry of the browser bundle (`scripts/build/build-board-web.ts`): the live
// board drawn in the page as a terminal draws it (`run-board-live.ts` → `watch`), from the rounds its
// server sends (`run-board-web-round.ts`) — every setting, fold, theme and sound the page's own. The
// page calls `start` once its splash is passed — the gesture that unlocks the audio — and hands its
// buttons' presses to `press` and its pings to `send`. The socket says `draw` as it opens and nothing
// more; the board starts on the server's first `hello`, and a socket that closes is opened again a
// second later, the board drawing its last round meanwhile. A server that stops cleanly says `stop`
// first: a themed board plays its ending and holds it, a calm notice over the held frame saying the
// board comes back by itself, and starts again from its
// opening on the next `hello`; a board in no theme, or a socket that closes without `stop`, shows the
// notice instead. A `hello` of another wire version than
// the bundle's — the server was updated under an open page — stops the page with a notice asking for a
// reload, and the socket is not opened again.

const RETRY_MS = 1000
const SOUNDS_WAIT_MS = 1500
const BOARD_GLOBAL = 'josh_run_board'
const { DRAW_KIND, HELLO_KIND, PONG_KIND, STOP_KIND, WIRE_VERSION, is_change, is_said } =
	run_board_wire_message
const OUTDATED = 'run:board was updated: reload the page to draw it'

interface Session {
	page: Page | undefined
	board: WebBoard | undefined
	rounds: WebRound
	pressed: Pressed
	// The board's loop ended by a throw: the notice saying so stays over any reconnect.
	is_stopped: boolean
	// The server speaks another wire version: the page waits for a reload and opens no socket again.
	is_outdated: boolean
	// The server stopped cleanly and the board plays its ending, held until the server is back: the
	// connection's alarm is not shown meanwhile, the calm notice once the ending holds.
	is_ending: boolean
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
	pressed: { flip: undefined, show: undefined, toggle: undefined, quit: undefined },
	is_stopped: false,
	is_outdated: false,
	is_ending: false,
}

const input = run_board_web_held.held_of()

function failed(cause: unknown): void {
	console.error('run:board', cause)
}

// The sounds kept from earlier pages found before the board starts (`run-board-web-sound-store.ts`), so
// a theme whose sounds are kept renders none; no longer than `SOUNDS_WAIT_MS`, so a slow or stuck
// IndexedDB never holds the board — it then renders as a page with no store does. The store's
// long-unused sounds are pruned after, off the frames.
async function sounds_ready(): Promise<void> {
	await Promise.race([
		run_board_sound_store.open(),
		new Promise((resolve) => {
			setTimeout(resolve, SOUNDS_WAIT_MS)
		}),
	])
	run_board_sound_store.prune()
}

// The keys typed held while the board waits; once it listens for its own, they are not taken here.
function typed_early(chunk: string): void {
	if (input.is_holding) run_board_web_held.work(input, () => session.pressed.typed?.(chunk))
}

// The board started once its kept sounds are found; what was typed and pressed meanwhile is worked as
// it starts, its keys and buttons taken.
async function played(board: WebBoard, theme: Theme | undefined): Promise<void> {
	run_board_web_held.hold(input)
	board.page.terminal.onData(typed_early)
	board.page.terminal.onBinary(typed_early)
	await sounds_ready()
	const watching = run_board_live.watch(run_board_web_ports.ports_of(board, theme), theme, failed)

	run_board_web_held.release(input)
	await watching
}

// The board's loop ended by a throw: said in the console with its stack and on the page's notice bar,
// which stays until a reload, as a terminal board leaves with the stack — never a blank screen alone.
async function watched(board: WebBoard, theme: Theme | undefined): Promise<void> {
	try {
		await played(board, theme)
	} catch (error) {
		failed(error)
		session.is_stopped = true
		board.page.stopped(error instanceof Error ? error.message : String(error))
	}
}

// The server back after a clean stop: the calm notice hidden, and the board, its ending held, starts
// again from its opening in the page as it is — its socket, keys and sounds kept.
function resumed(page: Page): void {
	if (!session.is_ending) return
	session.is_ending = false
	page.notice('none')
	session.pressed.stop?.again()
}

// The board started on the server's `hello`, once; a later hello after a clean stop opens it again.
function started(page: Page, hello: Hello): void {
	if (session.board !== undefined) {
		resumed(page)

		return
	}

	const board = { page, hello, rounds: session.rounds, pressed: session.pressed }
	const theme = run_board_web_store.launch_theme(page.store, hello)
	const is_sound_on = run_board_web_store.sound_of(page.store, hello)

	session.board = board
	page.state({ theme: theme ?? '', demo: false, sound: is_sound_on })
	void watched(board, theme)
}

// Which parts a message touches: a hello both, a change those its fields are of.
function parts_of(message: Change | Hello): { fast: boolean; slow: boolean } {
	if (!is_change(message)) return { fast: true, slow: true }
	const names = Object.keys(message).filter((name) => name !== 'seq')
	const fast = names.filter((name) => run_board_wire_names.is_fast(name))

	return { fast: fast.length > 0, slow: fast.length < names.length }
}

// A message taken; a change that missed one before it closes the socket, which opens again for a whole
// round.
function round_in(page: Page, message: Change | Hello, bytes: number): void {
	page.stats?.round(bytes, parts_of(message))
	if (!session.rounds.take(message)) sockets.socket?.close()
}

// A hello of another wire version: the page stops, says why, and opens no socket again.
function outdated(page: Page): void {
	session.is_outdated = true
	session.is_stopped = true
	page.stopped(OUTDATED)
	sockets.socket?.close()
}

function hello_in(page: Page, hello: Hello, bytes: number): void {
	if (hello.version !== WIRE_VERSION) {
		outdated(page)

		return
	}

	round_in(page, hello, bytes)
	started(page, hello)
}

// The ending of a clean stop over, its last frame held: the calm notice, unless the server came back
// while it played.
function ended(page: Page): void {
	if (session.is_ending) page.notice('stopped')
}

// The server stopping cleanly: the board plays its ending and holds it, no alarm shown as the socket
// closes. A board with no ending — none in no theme, or not started — says the socket closed as a kill.
function stop_in(page: Page): void {
	const { stop } = session.pressed

	session.is_ending =
		stop?.stop(() => {
			ended(page)
		}) ?? false
}

// What the server says beside the rounds: its stop, or the answer to a ping.
function said_in(page: Page, message: unknown): void {
	if (is_said<Stop>(message, STOP_KIND)) stop_in(page)
	if (is_said<Pong>(message, PONG_KIND)) page.stats?.pong(message.at)
}

// One message of the server's: its hello, a change, its stop, or the answer to a ping.
function received(page: Page, text: string): void {
	const message: unknown = JSON.parse(text)

	if (is_said<Hello>(message, HELLO_KIND)) hello_in(page, message, text.length)
	if (is_change(message)) round_in(page, message, text.length)
	said_in(page, message)
}

// The connection's alarm, unless the board stopped — that one stays until a reload — or holds the
// ending of its server's clean stop, whose calm notice stays until the server is back.
function noticed(page: Page, is_shown: boolean): void {
	if (!session.is_stopped && !session.is_ending) page.notice(is_shown ? 'lost' : 'none')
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
		if (session.is_outdated) return
		noticed(page, true)
		setTimeout(() => {
			connect(page)
		}, RETRY_MS)
	})
}

// The page's terminal lays its cells out by the board's measure (`run-board-web-widths.ts`) before the
// first frame is written to it. joshuafolkken/kit#9216: the screen is taken as the splash is passed, its
// cursor hidden under the board's loading box, so the page reads as the board being read until the first
// frame, across the socket's retries; the board enters it again as it starts, the same bytes.
function start(page: Page): void {
	if (session.page !== undefined) return
	session.page = page
	run_board_web_widths.register(page.terminal.unicode)
	run_board_live.entered(
		run_board_web_ports.screen_ports_of(page),
		run_board_screen.screen_of('live'),
	)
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
	['quit', () => session.pressed.quit?.()],
	[
		'theme',
		(message: Press) => {
			shown(message.value)
		},
	],
])

function press(message: Press): void {
	run_board_web_held.work(input, () => PRESSES.get(message.type)?.(message))
}

// A resize is read off the page's terminal at the next redraw (`BoardPorts.size`), as a terminal's pane
// is; the page still calls this, which asks nothing of the server.
function resized(): void {
	// nothing to say: no setting leaves the page
}

const run_board_web_main = { audio: run_board_web_audio, press, resized, send: send_on, start }

Reflect.set(globalThis, BOARD_GLOBAL, run_board_web_main)
