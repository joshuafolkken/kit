import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import { json_value } from '#scripts/lib/json-value'
import type { RawData, WebSocket } from 'ws'
import { z } from 'zod'
import { run_board_fold_store } from './run-board-fold-store'
import { run_board_frame_loop } from './run-board-frame-loop'
import { run_board_keys } from './run-board-keys'
import { run_board_paint } from './run-board-paint'
import { run_board_screen } from './run-board-screen'
import { run_board_serve_hub, type Hub } from './run-board-serve-hub'
import type { ServeOptions } from './run-board-serve-option'
import { run_board_serve_page } from './run-board-serve-page'
import type { BoardPorts } from './run-board-state'

// joshuafolkken/kit#9182: `josh run:board --serve <port>` — the live board drawn in a browser. One
// port answers the page (`run-board-serve-page.ts`), xterm.js's files and the socket the board's bytes
// go out on; the browser's size and keys come back on it (`run-board-serve-hub.ts`). The board's own
// writes, size and keys are these in place of the terminal's, so nothing it draws differs.

// What a served board is drawn through in place of the terminal.
type Surface = Pick<
	BoardPorts,
	'write' | 'drained' | 'settle' | 'whole_frame_due' | 'size' | 'is_tty' | 'keys' | 'color_depth'
>

interface Served {
	surface: Surface
	url: string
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
const REQUIRE = createRequire(import.meta.url)
const UNBOUND_NOTICE = 'josh run:board: cannot serve on'
// The longest side a browser may ask for, and the longest input taken from one message — a paste or a
// burst of the terminal's own reports fits; the board reads the bytes as they are.
const MAX_SIDE = 1000
const MAX_KEYS = 4096
const PING_KIND = 'ping'
const PONG_KIND = 'pong'
const side = z.number().int().min(1).max(MAX_SIDE)
const message_schema = z.discriminatedUnion('type', [
	z.object({ type: z.literal('key'), data: z.string().max(MAX_KEYS) }),
	z.object({ type: z.literal(run_board_serve_hub.SIZE_KIND), columns: side, rows: side }),
	z.object({ type: z.literal(PING_KIND), at: z.number() }),
])
// The colors xterm.js draws, whatever terminal the server was started from — or none: the board's
// text is colored by what stdout answers (`run-board-paint.ts`).
const RGB_COLOR_LEVEL = '3'
const FORCE_COLOR = 'FORCE_COLOR'
const COLOR_OFF = ['NO_COLOR', 'NODE_DISABLE_COLORS']
// The live board's screen: the bytes it enters with are what a browser that joins starts from, and
// the ones it leaves with end what is written to browsers.
const SCREEN = run_board_screen.screen_of('live')

// A file this install does not have answers as a path nothing is served on.
async function asset_reply(asset: Asset): Promise<Reply> {
	try {
		return { status: OK, type: asset.type, body: await readFile(REQUIRE.resolve(asset.module)) }
	} catch {
		return MISSING
	}
}

async function reply_to(path: string): Promise<Reply> {
	if (path === PAGE_PATH) return { status: OK, type: HTML, body: run_board_serve_page.PAGE }
	const asset = ASSETS.get(path)

	return asset === undefined ? MISSING : await asset_reply(asset)
}

async function respond(request: IncomingMessage, response: ServerResponse): Promise<void> {
	const [path = PAGE_PATH] = (request.url ?? PAGE_PATH).split(QUERY_START)
	const reply = await reply_to(path)

	response.writeHead(reply.status, { 'content-type': reply.type, 'cache-control': 'no-store' })
	response.end(reply.body)
}

// A page from another site must not type the board's keys: a browser names the page's origin, which
// is this server's own or refused. A client that names none is no browser.
function is_own_origin(origin: string | undefined, host: string | undefined): boolean {
	if (origin === undefined) return true

	return URL.canParse(origin) && new URL(origin).host === host
}

function text_of(data: RawData): string {
	return Buffer.isBuffer(data) ? data.toString('utf8') : ''
}

type BoardMessage = Exclude<z.infer<typeof message_schema>, { type: typeof PING_KIND }>

function to_board(hub: Hub, message: BoardMessage): void {
	if (message.type === 'key') hub.key(message.data)
	else hub.resize({ rows: message.rows, columns: message.columns })
}

// A message that is none of a key, a size or a ping is dropped. A ping is answered at once with the
// time it carries, outside the board, so the page's stats can tell the network's part of a lag
// (`run-board-serve-stats.ts`).
function take(hub: Hub, text: string, reply: (message: string) => void): void {
	const message = json_value.parse_with(text, message_schema)

	if (message === undefined) return
	if (message.type === PING_KIND) reply(JSON.stringify({ type: PONG_KIND, at: message.at }))
	else to_board(hub, message)
}

function seat(hub: Hub, socket: WebSocket): void {
	const leave = hub.join({
		send: (message) => {
			if (socket.readyState === socket.OPEN) socket.send(message)
		},
		queued: () => socket.bufferedAmount,
	})

	socket.on('message', (data) => {
		take(hub, text_of(data), (message) => {
			if (socket.readyState === socket.OPEN) socket.send(message)
		})
	})
	socket.on('close', leave)
	socket.on('error', leave)
}

function ignore(): void {
	// a browser has no terminal mode to set, and its Ctrl-C leaves the board up for the other viewers
}

// Once the board has left its screen, what it still writes — `--timing`'s report — has no screen in a
// browser to land on, and is said on this terminal.
function writer(hub: Hub): Pick<BoardPorts, 'write' | 'settle'> {
	const state = { is_leaving: false, has_left: false }

	return {
		write: (bytes) => {
			if (state.has_left) process.stderr.write(bytes)
			else hub.write(bytes)
			if (state.is_leaving && bytes.includes(SCREEN.leave)) state.has_left = true
		},
		settle: () => {
			state.is_leaving = true
		},
	}
}

// A viewer's Ctrl-C never reaches the board's keys: they share one board, which only this terminal's
// Ctrl-C ends — and on a board a theme run draws, the key plays the ending the board then stays on
// (`run-board-theme-keys.ts` → `ending_input`). Only that byte is taken out; every other one passes as
// it came, and a chunk left empty is not handed on.
function viewer_keys(on_data: (chunk: string) => void): (chunk: string) => void {
	return (chunk) => {
		const kept = chunk.replaceAll(run_board_keys.CTRL_C, '')

		if (kept !== '') on_data(kept)
	}
}

function surface_of(hub: Hub): Surface {
	return {
		...writer(hub),
		// No viewer is waited for: a slow one is the hub's to drop.
		drained: undefined,
		whole_frame_due: hub.whole_frame_due,
		size: hub.size,
		is_tty: true,
		color_depth: () => run_board_paint.RGB_COLOR_DEPTH,
		keys: {
			is_tty: true,
			raw: ignore,
			listen: (on_data) => {
				hub.listen(viewer_keys(on_data))
			},
			close: hub.mute,
			interrupt: ignore,
			store: run_board_fold_store.file_store(),
		},
	}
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

async function sockets_on(server: Server, hub: Hub): Promise<void> {
	const { WebSocketServer: SOCKET_SERVER } = await import('ws')
	const sockets = new SOCKET_SERVER({
		server,
		perMessageDeflate: false,
		verifyClient: ({ origin, req }: { origin?: string; req: IncomingMessage }) =>
			is_own_origin(origin, req.headers.host),
	})

	// The socket server repeats the HTTP server's errors, which `listening` answers.
	sockets.on('error', ignore)
	sockets.on('connection', (socket) => {
		seat(hub, socket)
	})
}

// The board's surface and the address a browser opens, once the port is bound; where it cannot be,
// the line that says why.
async function start(options: ServeOptions): Promise<Served | Unbound> {
	const hub = run_board_serve_hub.hub_of(SCREEN.enter, run_board_frame_loop.DEFAULT_SIZE)
	const server = createServer((request, response) => {
		void respond(request, response)
	})

	await sockets_on(server, hub)
	const port = await listening(server, options)
	const address = `${options.host}:${String(options.port)}`

	if (port instanceof Error) return { failure: `${UNBOUND_NOTICE} ${address}: ${port.message}` }
	in_color()

	return { surface: surface_of(hub), url: `http://${options.host}:${String(port)}/` }
}

const run_board_serve = { is_own_origin, start, surface_of, take }

export { run_board_serve }
export type { Served, Surface }
