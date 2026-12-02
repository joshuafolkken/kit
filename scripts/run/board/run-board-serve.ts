import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import type { VerifyClientCallbackAsync } from 'ws'
import { run_board_serve_bundle, type Bundle } from './run-board-serve-bundle'
import { run_board_serve_host } from './run-board-serve-host'
import { run_board_serve_hub } from './run-board-serve-hub'
import { run_board_serve_icons, type Icons } from './run-board-serve-icons'
import type { ServeOptions } from './run-board-serve-option'
import { run_board_serve_page } from './run-board-serve-page'
import { run_board_serve_seat } from './run-board-serve-seat'
import { run_board_serve_wire, type Wired } from './run-board-serve-wire'
import type { BoardPorts } from './run-board-state'
import type { Theme } from './run-board-theme-defs'

// joshuafolkken/kit#9182: `josh run:board --serve <port>` — the live board drawn in browsers. One port
// answers the page (`run-board-serve-page.ts`), the board's browser bundle, xterm.js's files and the
// sockets. Every browser draws the board itself, with its own size, theme, folds and sounds, from the
// one round the server reads (`run-board-serve-hub.ts`) and sends to them all
// (`run-board-serve-wire.ts`); the server's own terminal draws none.

// What a served board takes in place of the terminal's: it is live though no terminal draws it.
type Surface = Pick<BoardPorts, 'is_tty'>

// The served board run on the server's ports until the process ends, in place of the one board a
// terminal draws (`run-board-live.ts` → `watch`).
type Watch = (
	board: BoardPorts,
	theme: Theme | undefined,
	failed?: (cause: unknown) => void,
) => Promise<void>

interface Served {
	surface: Surface
	watch: Watch
	url: string
}

// What the sockets are seated at: none until the board is watched.
interface Seats {
	wired: Wired | undefined
}

interface Unbound {
	failure: string
}

// The names the server answers to (`run-board-serve-host.ts`).
type Allowed = ReadonlyArray<string>

// What `ws` asks a socket's upgrade to be judged by, and how the judgement is given back.
interface Handshake {
	origin?: string
	req: IncomingMessage
}

interface Asset {
	module: string
	type: string
}

interface Reply {
	status: number
	type: string
	body: string | Buffer
	// How long a browser keeps the answer; none, never.
	cache?: string
}

const OK = 200
const FORBIDDEN = 403
const NOT_FOUND = 404
const FOREIGN_ORIGIN = 'josh run:board: a page from another site is not served\n'
const HTML = 'text/html; charset=utf-8'
const SCRIPT = 'text/javascript; charset=utf-8'
const STYLE = 'text/css; charset=utf-8'
const TEXT = 'text/plain; charset=utf-8'
const PAGE_PATH = '/'
const QUERY_START = '?'
const MISSING: Reply = { status: NOT_FOUND, type: TEXT, body: 'not found\n' }
// xterm.js as its packages ship it, read where this install keeps them.
const ASSETS: ReadonlyMap<string, Asset> = new Map([
	['/xterm.js', { module: '@xterm/xterm/lib/xterm.js', type: SCRIPT }],
	['/xterm.css', { module: '@xterm/xterm/css/xterm.css', type: STYLE }],
	['/addon-fit.js', { module: '@xterm/addon-fit/lib/addon-fit.js', type: SCRIPT }],
	['/addon-webgl.js', { module: '@xterm/addon-webgl/lib/addon-webgl.js', type: SCRIPT }],
])
const NOT_KEPT = 'no-store'
const KEPT = 'public, max-age=31536000, immutable'
const REQUIRE = createRequire(import.meta.url)
const UNBOUND_NOTICE = 'josh run:board: cannot serve on'
// The colors xterm.js draws, whatever terminal the server was started from — or none: the board's
// text is colored by what stdout answers (`run-board-paint.ts`).
const RGB_COLOR_LEVEL = '3'
const FORCE_COLOR = 'FORCE_COLOR'
const COLOR_OFF = ['NO_COLOR', 'NODE_DISABLE_COLORS']
// joshuafolkken/kit#9182: a message at the threshold or past it is deflated on its own, so a row's
// change or a snapshot costs about half its text or less on the way; a smaller one — a gauge, a ping,
// a plan read's flags — is sent as it is, where deflating saves a few bytes at most (measured on the
// plain JSON wire: under 128 B about 7%, from 384 B about half). No context is kept between messages in
// either direction, so the server holds no compression state for any socket.
const DEFLATE_THRESHOLD = 256
const DEFLATE = {
	threshold: DEFLATE_THRESHOLD,
	serverNoContextTakeover: true,
	clientNoContextTakeover: true,
}

// A file this install does not have answers as a path nothing is served on.
async function asset_reply(asset: Asset): Promise<Reply> {
	try {
		return { status: OK, type: asset.type, body: await readFile(REQUIRE.resolve(asset.module)) }
	} catch {
		return MISSING
	}
}

const NO_ICONS = run_board_serve_icons.icons_of([])

// The page, the board's browser bundle and the icons, set as the server starts
// (`run-board-serve-bundle.ts`, `run-board-serve-icons.ts`).
const SERVED: { page: string; bundle: Bundle | undefined; icons: Icons } = {
	page: run_board_serve_page.page_of(run_board_serve_bundle.NO_BUNDLE, NO_ICONS.head),
	bundle: undefined,
	icons: NO_ICONS,
}

// The bundle and the icons read from `directories`, and the page that loads them.
async function bundled(directories?: ReadonlyArray<URL>): Promise<void> {
	const bundle = await run_board_serve_bundle.bundle_of(directories)
	const icons = await run_board_serve_icons.served_of(
		async (file) => await run_board_serve_bundle.built_of(file, directories),
	)
	const bundle_path = bundle?.path ?? run_board_serve_bundle.NO_BUNDLE

	Object.assign(SERVED, {
		bundle,
		icons,
		page: run_board_serve_page.page_of(bundle_path, icons.head),
	})
}

// An icon, the manifest or the favicon; one under its digest's name is kept.
function icon_reply(path: string): Reply | undefined {
	const route = SERVED.icons.routes.get(path)

	if (route === undefined) return undefined

	const cache = route.digested ? KEPT : NOT_KEPT

	return { status: OK, type: route.type, body: route.body, cache }
}

// The page, the bundle under its digest's name, or an icon; none for any other path.
function own_reply(path: string): Reply | undefined {
	if (path === PAGE_PATH) return { status: OK, type: HTML, body: SERVED.page }
	const { bundle } = SERVED

	if (bundle?.path === path) return { status: OK, type: SCRIPT, body: bundle.body, cache: KEPT }

	return icon_reply(path)
}

async function reply_to(path: string): Promise<Reply> {
	const own = own_reply(path)

	if (own !== undefined) return own
	const asset = ASSETS.get(path)

	return asset === undefined ? MISSING : await asset_reply(asset)
}

// A request whose `Host` the server does not answer to is refused before any path is read.
async function request_reply(request: IncomingMessage, allowed: Allowed): Promise<Reply> {
	const refusal = run_board_serve_host.refusal_of(request.headers.host, allowed)

	if (refusal !== undefined) return { status: FORBIDDEN, type: TEXT, body: refusal }
	const [path = PAGE_PATH] = (request.url ?? PAGE_PATH).split(QUERY_START)

	return await reply_to(path)
}

async function respond(
	request: IncomingMessage,
	response: ServerResponse,
	allowed: Allowed,
): Promise<void> {
	const reply = await request_reply(request, allowed)

	const headers = { 'content-type': reply.type, 'cache-control': reply.cache ?? NOT_KEPT }

	response.writeHead(reply.status, headers)
	response.end(reply.body)
}

// A page from another site must not read the board's rounds: a browser names the page's origin, which
// is this server's own or refused. A client that names none is no browser.
function is_own_origin(origin: string | undefined, host: string | undefined): boolean {
	if (origin === undefined) return true

	return URL.canParse(origin) && new URL(origin).host === host
}

// Why a socket is refused: a `Host` the server does not answer to, or a page from another site; none
// for a socket it takes.
function socket_refusal(info: Handshake, allowed: Allowed): string | undefined {
	const { host } = info.req.headers

	return (
		run_board_serve_host.refusal_of(host, allowed) ??
		(is_own_origin(info.origin, host) ? undefined : FOREIGN_ORIGIN)
	)
}

function ignore(): void {
	// the socket server repeats the HTTP server's errors, which `listening` answers
}

function in_color(): void {
	process.env[FORCE_COLOR] = RGB_COLOR_LEVEL
	for (const name of COLOR_OFF) Reflect.deleteProperty(process.env, name)
}

// The port bound, or why it could not be: taken by another program, or an address this machine lacks.
async function listening(server: Server, options: ServeOptions): Promise<number | Error> {
	return await new Promise<number | Error>((resolve) => {
		server.once('error', resolve)
		server.listen(options.port, options.host, () => {
			const { port } = server.address() as AddressInfo

			resolve(port)
		})
	})
}

// A socket that connects before the board is watched is closed: its page asks again in a second.
// A refused upgrade is answered 403 in plain text, so the `Host` it names is never read as HTML.
async function sockets_on(server: Server, seats: Seats, allowed: Allowed): Promise<void> {
	const { WebSocketServer: SOCKET_SERVER } = await import('ws')
	const sockets = new SOCKET_SERVER({
		server,
		perMessageDeflate: DEFLATE,
		verifyClient: (info: Handshake, done: Parameters<VerifyClientCallbackAsync>[1]) => {
			const refusal = socket_refusal(info, allowed)

			done(refusal === undefined, FORBIDDEN, refusal, { 'Content-Type': TEXT })
		},
	})

	sockets.on('error', ignore)
	sockets.on('connection', (socket) => {
		if (seats.wired === undefined) socket.close()
		else run_board_serve_seat.seat(seats.wired, socket)
	})
}

// The served board from here on: the round read once for every socket and sent to them all. The
// server has no screen of its own to leave and sounds nothing; its exit is registered so what the
// launch does as a board leaves — the held output said, `--timing`'s report — still happens. A clean
// stop says `stop` to every browser before the process exits, so each plays its ending; a kill says
// nothing.
function watcher(seats: Seats): Watch {
	return async (board, theme, failed) => {
		const shared = run_board_serve_hub.shared_of(board)
		const wired = run_board_serve_wire.wired_of(board, theme)

		shared.listen(async (round) => {
			await Promise.resolve()
			if (round !== undefined) wired.round(round)
		})
		seats.wired = wired
		board.on_exit(ignore)
		board.on_stop?.(wired.stop)
		await shared.pump(failed)
	}
}

// The HTTP server with its sockets, both answering only the names `options` allows.
async function server_of(options: ServeOptions, seats: Seats): Promise<Server> {
	const allowed = run_board_serve_host.allowed_of(options)
	const server = createServer((request, response) => {
		void respond(request, response, allowed)
	})

	await sockets_on(server, seats, allowed)

	return server
}

// The served board and the address a browser opens, once the port is bound; where it cannot be, the
// line that says why.
async function start(options: ServeOptions): Promise<Served | Unbound> {
	const seats: Seats = { wired: undefined }

	await bundled()
	const server = await server_of(options, seats)
	const port = await listening(server, options)
	const address = `${options.host}:${String(options.port)}`

	if (port instanceof Error) return { failure: `${UNBOUND_NOTICE} ${address}: ${port.message}` }
	in_color()

	const url = `http://${options.host}:${String(port)}/`

	return { surface: { is_tty: true }, watch: watcher(seats), url }
}

const run_board_serve = { bundled, is_own_origin, request_reply, socket_refusal, start }

export { run_board_serve }
export type { Served, Surface, Watch }
