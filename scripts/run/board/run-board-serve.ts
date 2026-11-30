import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import { run_board_serve_bundle, type Bundle } from './run-board-serve-bundle'
import { run_board_serve_hub } from './run-board-serve-hub'
import type { ServeOptions } from './run-board-serve-option'
import { run_board_serve_page } from './run-board-serve-page'
import { run_board_serve_seat } from './run-board-serve-seat'
import { run_board_serve_sound } from './run-board-serve-sound'
import type { ViewHost } from './run-board-serve-view'
import { run_board_serve_wire } from './run-board-serve-wire'
import type { BoardPorts } from './run-board-state'
import type { Theme } from './run-board-theme-defs'

// joshuafolkken/kit#9182: `josh run:board --serve <port>` — the live board drawn in browsers. One port
// answers the page (`run-board-serve-page.ts`), xterm.js's files and the sockets. Every browser is
// drawn a board of its own — its size, theme and folds (`run-board-serve-view.ts`) — over the one
// round the server reads and the one sound it plays (`run-board-serve-hub.ts`); the server's own
// terminal draws none.

// What a served board takes in place of the terminal's: it is live though no terminal draws it.
type Surface = Pick<BoardPorts, 'is_tty'>

// The served board run on the server's ports until the process ends, in place of the one board a
// terminal draws (`run-board-live.ts` → `watch`).
type Watch = (
	board: BoardPorts,
	theme: Theme | undefined,
	failed?: ViewHost['failed'],
) => Promise<void>

interface Served {
	surface: Surface
	watch: Watch
	url: string
}

// What the sockets are seated at: none until the board is watched.
interface Seats {
	host: ViewHost | undefined
}

interface Unbound {
	failure: string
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
const NOT_FOUND = 404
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
	[
		'/addon-unicode11.js',
		{ module: '@xterm/addon-unicode11/lib/addon-unicode11.js', type: SCRIPT },
	],
])
const WAV = 'audio/wav'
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

// A rendered sound of the cache (`run-board-serve-sound.ts`): its name carries a digest of what it is,
// so a browser keeps it for good; one the cache does not hold answers as a path nothing is served on.
async function sound_reply(file: string): Promise<Reply> {
	try {
		return { status: OK, type: WAV, body: await readFile(file), cache: KEPT }
	} catch {
		return MISSING
	}
}

// The page and the board's browser bundle, set as the server starts (`run-board-serve-bundle.ts`).
const SERVED: { page: string; bundle: Bundle | undefined } = {
	page: run_board_serve_page.page_of(run_board_serve_bundle.NO_BUNDLE),
	bundle: undefined,
}

// The bundle read, and the page that loads it.
async function bundled(): Promise<void> {
	const bundle = await run_board_serve_bundle.bundle_of()

	SERVED.bundle = bundle
	SERVED.page = run_board_serve_page.page_of(bundle?.path ?? run_board_serve_bundle.NO_BUNDLE)
}

// The page, or the bundle under its digest's name; none for any other path.
function own_reply(path: string): Reply | undefined {
	if (path === PAGE_PATH) return { status: OK, type: HTML, body: SERVED.page }
	const { bundle } = SERVED

	if (bundle?.path !== path) return undefined

	return { status: OK, type: SCRIPT, body: bundle.body, cache: KEPT }
}

async function reply_to(path: string): Promise<Reply> {
	const own = own_reply(path)

	if (own !== undefined) return own
	const sound = run_board_serve_sound.file_of(path)

	if (sound !== undefined) return await sound_reply(sound)
	const asset = ASSETS.get(path)

	return asset === undefined ? MISSING : await asset_reply(asset)
}

async function respond(request: IncomingMessage, response: ServerResponse): Promise<void> {
	const [path = PAGE_PATH] = (request.url ?? PAGE_PATH).split(QUERY_START)
	const reply = await reply_to(path)

	const headers = { 'content-type': reply.type, 'cache-control': reply.cache ?? NOT_KEPT }

	response.writeHead(reply.status, headers)
	response.end(reply.body)
}

// A page from another site must not type the board's keys: a browser names the page's origin, which
// is this server's own or refused. A client that names none is no browser.
function is_own_origin(origin: string | undefined, host: string | undefined): boolean {
	if (origin === undefined) return true

	return URL.canParse(origin) && new URL(origin).host === host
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
async function sockets_on(server: Server, seats: Seats): Promise<void> {
	const { WebSocketServer: SOCKET_SERVER } = await import('ws')
	const sockets = new SOCKET_SERVER({
		server,
		perMessageDeflate: DEFLATE,
		verifyClient: ({ origin, req }: { origin?: string; req: IncomingMessage }) =>
			is_own_origin(origin, req.headers.host),
	})

	sockets.on('error', ignore)
	sockets.on('connection', (socket) => {
		if (seats.host === undefined) socket.close()
		else run_board_serve_seat.seat(seats.host, socket)
	})
}

// The served board from here on: the sockets seated at views of it and the round read once for them
// all. The server has no screen of its own to leave and sounds nothing; its exit is registered so what
// the launch does as a board leaves — the held output said, `--timing`'s report — still happens.
function watcher(seats: Seats): Watch {
	return async (board, theme, failed) => {
		const shared = run_board_serve_hub.shared_of(board)
		const wired = run_board_serve_wire.wired_of(board, theme)

		shared.listen(async (round) => {
			await Promise.resolve()
			if (round !== undefined) wired.round(round)
		})
		seats.host = { board, theme, failed, shared, wired }
		board.on_exit(ignore)
		await shared.pump(failed)
	}
}

// The served board and the address a browser opens, once the port is bound; where it cannot be, the
// line that says why.
async function start(options: ServeOptions): Promise<Served | Unbound> {
	const seats: Seats = { host: undefined }

	await bundled()
	const server = createServer((request, response) => {
		void respond(request, response)
	})

	await sockets_on(server, seats)
	const port = await listening(server, options)
	const address = `${options.host}:${String(options.port)}`

	if (port instanceof Error) return { failure: `${UNBOUND_NOTICE} ${address}: ${port.message}` }
	in_color()

	const url = `http://${options.host}:${String(port)}/`

	return { surface: { is_tty: true }, watch: watcher(seats), url }
}

const run_board_serve = { is_own_origin, start }

export { run_board_serve }
export type { Served, Surface, Watch }
