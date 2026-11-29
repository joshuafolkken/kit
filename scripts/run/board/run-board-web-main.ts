import { run_board_base, type BaseMessage, type Hello } from './run-board-base'
import { run_board_live } from './run-board-live'
import type { Theme } from './run-board-theme-defs'
import { run_board_theme_run } from './run-board-theme-run'
import { run_board_web_audio } from './run-board-web-audio'
import { run_board_web_clock } from './run-board-web-clock'
import { run_board_web_ports, type Page, type Pressed, type WebBoard } from './run-board-web-ports'
import { run_board_web_store } from './run-board-web-store'
import { run_board_web_tick, type WebTick } from './run-board-web-tick'

// joshuafolkken/kit#9182: the entry of the browser bundle (`scripts/build/build-board-web.ts`): the live
// board drawn in the page, as a terminal draws it (`run-board-live.ts` → `watch`), its seconds the
// server's bases (`run-board-web-tick.ts`). The page calls `start` once its splash is passed — the
// gesture that unlocks the audio — and hands its buttons' presses to `press`, its pings to `send` and
// its pane's resizes to `resized`. The socket says `draw` as it opens, so the server seats it as a
// board drawn here, and the board starts on the server's `hello`; a socket that closes is opened again
// a second later, and the board, still drawing its last base, says its params to the new one.

const RETRY_MS = 1000
const BOARD_GLOBAL = 'josh_run_board'
const PONG_KIND = 'pong'

interface Session {
	page: Page | undefined
	board: WebBoard | undefined
	web: WebTick
	clock: ReturnType<typeof run_board_web_clock.clock_of>
	pressed: Pressed
}

// A press of the page's buttons (`run-board-serve-controls.ts`).
interface Press {
	type: string
	value?: string | undefined
}

// The server's answer to a ping, with the moment the ping carried.
interface Pong {
	type: typeof PONG_KIND
	at: number
}

// A server's message of `kind`: the server is the board's own, so its shape is what it sends.
function is_said<Message extends { type: string }>(
	value: unknown,
	kind: Message['type'],
): value is Message {
	return typeof value === 'object' && value !== null && Reflect.get(value, 'type') === kind
}

const sockets: { socket: WebSocket | undefined } = { socket: undefined }

function send_on(message: unknown): void {
	const { socket } = sockets

	if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}

const session: Session = {
	page: undefined,
	board: undefined,
	web: run_board_web_tick.web_tick_of(send_on),
	clock: run_board_web_clock.clock_of(),
	pressed: { flip: undefined, show: undefined, toggle: undefined },
}

function failed(cause: unknown): void {
	console.error('run:board', cause)
}

async function watched(board: WebBoard, theme: Theme | undefined): Promise<void> {
	try {
		await run_board_live.watch(run_board_web_ports.ports_of(board, theme), theme, failed)
	} catch (error) {
		failed(error)
	}
}

// The board started on the server's `hello`, once.
function started(page: Page, hello: Hello): void {
	if (session.board !== undefined) return
	const board = { page, hello, clock: session.clock, web: session.web, pressed: session.pressed }
	const theme = run_board_web_store.launch_theme(page.store, hello)
	const is_sound_on = run_board_web_store.sound_of(page.store, hello)

	session.board = board
	page.state({ theme: theme ?? '', demo: false, sound: is_sound_on })
	void watched(board, theme)
}

function based(page: Page, message: BaseMessage, bytes: number): void {
	page.stats?.message(bytes)
	run_board_web_clock.seen(session.clock, message.now)
	session.web.take(message)
}

// One message of the server's: its hello, a base, or the answer to a ping.
function received(page: Page, text: string): void {
	const message: unknown = JSON.parse(text)

	if (is_said<Hello>(message, run_board_base.HELLO_KIND)) started(page, message)
	if (is_said<BaseMessage>(message, run_board_base.BASE_KIND)) based(page, message, text.length)
	if (is_said<Pong>(message, PONG_KIND)) page.stats?.pong(message.at)
}

function connect(page: Page): void {
	const socket = new WebSocket(page.socket_url)

	sockets.socket = socket
	socket.addEventListener('open', () => {
		page.notice(false)
		send_on({ type: run_board_base.DRAW_KIND })
		session.web.again()
	})
	socket.addEventListener('message', (event) => {
		if (typeof event.data === 'string') received(page, event.data)
	})
	socket.addEventListener('close', () => {
		page.notice(true)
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

const run_board_web_main = {
	audio: run_board_web_audio,
	press,
	resized: () => {
		session.web.redraw()
	},
	send: send_on,
	start,
}

Reflect.set(globalThis, BOARD_GLOBAL, run_board_web_main)
