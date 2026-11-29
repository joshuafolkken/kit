// joshuafolkken/kit#9182: the page a served board is watched on. xterm.js draws the bytes the board
// writes, so the browser and the terminal share one renderer and a theme added to one is on both.
//
// Every browser is drawn a board of its own (`run-board-serve-view.ts`). The socket carries its bytes
// as binary messages and its control messages as text: `size`, the size the board is drawn at from
// here on, applied in turn with the bytes around it — the page never resizes its terminal on its own
// word — and `save`, what this browser is to keep. The page sends the size its window fits and the keys
// typed. `?stats` in the address shows where a lag comes from (`run-board-serve-stats.ts`).
//
// A third control message, `sound`, is the view's sounds, played here (`run-board-serve-audio.ts`).
//
// The folds, the theme and the sound switch are this browser's own: kept in its `localStorage` under
// `STORE_KEY`, sent
// with the first size of each connection, and written as the board says `save`. The size is never
// kept. Content of another `version` is read as nothing kept, and a browser that refuses the storage
// (private mode) draws the board without keeping anything.

import { run_board_serve_audio } from './run-board-serve-audio'
import { run_board_serve_seat } from './run-board-serve-seat'
import { run_board_serve_stats } from './run-board-serve-stats'

const STORE_KEY = 'josh-run-board'

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>josh run:board</title>
<link rel="stylesheet" href="/xterm.css">
<style>
html, body { height: 100%; margin: 0; background: #000; overflow: hidden; }
#board { height: 100%; }
#notice {
	position: fixed; top: 0; left: 0; right: 0; z-index: 10; padding: 6px 12px;
	background: #7a1f1f; color: #fff; font: 13px Menlo, Monaco, Consolas, monospace;
}
</style>
</head>
<body>
<div id="board"></div>
<div id="notice" hidden>run:board is not running here — retrying…</div>
<script src="/xterm.js"></script>
<script src="/addon-fit.js"></script>
<script src="/addon-webgl.js"></script>
<script src="/addon-unicode11.js"></script>
<script>${run_board_serve_stats.STATS_SCRIPT}</script>
<script>${run_board_serve_audio.AUDIO_SCRIPT}</script>
<script>
const RETRY_MS = 1000
const STORE_KEY = '${STORE_KEY}'
const STORE_VERSION = ${String(run_board_serve_seat.STORED_VERSION)}
const terminal = new Terminal({
	allowProposedApi: true,
	cursorBlink: false,
	scrollback: 0,
	fontFamily: 'Menlo, Monaco, "SF Mono", Consolas, "DejaVu Sans Mono", monospace',
	fontSize: 14,
	theme: { background: '#000000' },
})
const fit = new FitAddon.FitAddon()
const notice = document.getElementById('notice')
let socket

terminal.loadAddon(fit)
// The board counts an emoji as two cells, as Unicode 11's widths do; xterm.js's own table counts one.
terminal.loadAddon(new Unicode11Addon.Unicode11Addon())
terminal.unicode.activeVersion = '11'
terminal.open(document.getElementById('board'))

// The DOM renderer of the page draws where WebGL is refused or lost; the stats say which draws.
try {
	const webgl = new WebglAddon.WebglAddon()

	webgl.onContextLoss(() => {
		webgl.dispose()
		board_stats?.renderer('dom (webgl context lost)')
	})
	terminal.loadAddon(webgl)
	board_stats?.renderer('webgl')
} catch {
	board_stats?.renderer('dom (webgl refused)')
}

function send(message) {
	if (socket !== undefined && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}

// What this browser kept, nothing where it kept none, another version's, or refuses the storage.
function stored() {
	try {
		const kept = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null')

		return kept !== null && kept.version === STORE_VERSION ? kept : undefined
	} catch {
		return undefined
	}
}

// The folds or the theme the board said to keep, beside what is kept already.
function keep(message) {
	const kept = { ...stored(), version: STORE_VERSION }

	if (Array.isArray(message.folded)) kept.folded = message.folded
	if (typeof message.theme === 'string') kept.theme = message.theme
	if (typeof message.sound === 'boolean') kept.sound = message.sound

	try {
		localStorage.setItem(STORE_KEY, JSON.stringify(kept))
	} catch {
		// the board is drawn without keeping anything
	}
}

// The first size of a connection carries what this browser kept, which the board starts from.
function report_size(is_first) {
	const size = fit.proposeDimensions()

	if (size === undefined) return
	send({ type: 'size', columns: size.cols, rows: size.rows, stored: is_first ? stored() : undefined })
}

// A size is queued behind the bytes already written, so it lands between the frames the board sent it
// between; a pong is the stats' own.
function control(message) {
	if (message.type === 'pong') board_stats?.pong(message.at)
	else if (message.type === 'save') keep(message)
	else if (message.type === 'sound') board_audio.take(message)
	else if (message.type === 'size') terminal.write('', () => terminal.resize(message.columns, message.rows))
}

function typed(data) {
	board_stats?.key()
	send({ type: 'key', data })
}

function connect() {
	socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host)
	socket.binaryType = 'arraybuffer'
	socket.addEventListener('open', () => {
		notice.hidden = true
		report_size(true)
	})
	socket.addEventListener('message', (event) => {
		if (typeof event.data === 'string') {
			control(JSON.parse(event.data))

			return
		}

		board_stats?.message(event.data.byteLength)
		terminal.write(new Uint8Array(event.data))
	})
	// The board ended, or the way to it broke: said over the last frame, which is no longer live.
	socket.addEventListener('close', () => {
		board_audio.silence()
		notice.hidden = false
		setTimeout(connect, RETRY_MS)
	})
}

// Both as they are: what the terminal reports as text, and as bytes (a legacy mouse encoding).
terminal.onData(typed)
terminal.onBinary(typed)
board_stats?.attach(terminal, send)
addEventListener('resize', () => report_size(false))
connect()
terminal.focus()
</script>
</body>
</html>
`

const run_board_serve_page = { PAGE }

export { run_board_serve_page }
