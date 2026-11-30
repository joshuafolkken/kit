// joshuafolkken/kit#9182: the page a served board is watched on. xterm.js draws the bytes the board
// writes, so the browser and the terminal share one renderer and a theme added to one is on both.
//
// Every browser is drawn a board of its own (`run-board-serve-view.ts`). The socket carries its bytes
// as binary messages and its control messages as text: `size`, the size the board is drawn at from
// here on, applied in turn with the bytes around it — the page never resizes its terminal on its own
// word — and `save`, what this browser is to keep. The page sends the size its window fits and the keys
// typed. `?stats` in the address shows where a lag comes from (`run-board-serve-stats.ts`).
//
// A third control message, `sound`, is the view's sounds, played here (`run-board-serve-audio.ts`),
// and a fourth, `state`, what the page's buttons show (`run-board-serve-controls.ts`). The text size
// those buttons set is the terminal's font size, kept with the rest and read by the page alone.
//
// The folds, the theme and the sound switch are this browser's own: kept in its `localStorage` under
// `STORE_KEY`, sent
// with the first size of each connection, and written as the board says `save`. The size is never
// kept. Content of another `version` is read as nothing kept, and a browser that refuses the storage
// (private mode) draws the board without keeping anything.

import { run_board_serve_audio } from './run-board-serve-audio'
import { run_board_serve_controls } from './run-board-serve-controls'
import { run_board_serve_link } from './run-board-serve-link'
import { run_board_serve_seat } from './run-board-serve-seat'
import { run_board_serve_splash } from './run-board-serve-splash'
import { run_board_serve_stats } from './run-board-serve-stats'

const STORE_KEY = 'josh-run-board'
// The even inset around the terminal, inside the safe area, so no text touches the window's edge. It is
// the terminal element's padding, which the fit addon takes off before it counts the columns and rows,
// so the size the board is drawn at is the padded one.
const BOARD_INSET = '12px'
const INSET_STYLE = `#board .xterm {
	padding: calc(${BOARD_INSET} + env(safe-area-inset-top, 0px)) calc(${BOARD_INSET} + env(safe-area-inset-right, 0px))
		calc(${BOARD_INSET} + env(safe-area-inset-bottom, 0px)) calc(${BOARD_INSET} + env(safe-area-inset-left, 0px));
	height: 100%; box-sizing: border-box; background: #000;
}`

const BUNDLE_SLOT = '%BUNDLE%'

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>josh run:board</title>
<link rel="stylesheet" href="/xterm.css">
<style>
html, body { height: 100%; margin: 0; background: #000; overflow: hidden; }
#board { height: 100%; height: 100dvh; overflow: hidden; }
${INSET_STYLE}
${run_board_serve_controls.CONTROLS_STYLE}
${run_board_serve_splash.SPLASH_STYLE}
${run_board_serve_link.LINK_STYLE}
#notice {
	position: fixed; top: 0; left: 0; right: 0; z-index: 10; padding: 6px 12px;
	background: #7a1f1f; color: #fff; font: 13px Menlo, Monaco, Consolas, monospace;
}
</style>
</head>
<body>
<div id="board"></div>
<div id="notice" hidden>run:board is not running here — retrying…</div>
${run_board_serve_link.LINK_HTML}
${run_board_serve_controls.CONTROLS_HTML}
${run_board_serve_splash.SPLASH_HTML}
<script src="/xterm.js"></script>
<script src="/addon-fit.js"></script>
<script src="/addon-webgl.js"></script>
<script src="/addon-unicode11.js"></script>
<script src="${BUNDLE_SLOT}"></script>
<script>${run_board_serve_stats.STATS_SCRIPT}</script>
<script>${run_board_serve_link.LINK_SCRIPT}</script>
<script>${run_board_serve_audio.AUDIO_SCRIPT}</script>
<script>${run_board_serve_controls.CONTROLS_SCRIPT}</script>
<script>${run_board_serve_splash.SPLASH_SCRIPT}</script>
<script>
const RETRY_MS = 1000
const STORE_KEY = '${STORE_KEY}'
const STORE_VERSION = ${String(run_board_serve_seat.STORED_VERSION)}
const terminal = new Terminal({
	allowProposedApi: true,
	cursorBlink: false,
	scrollback: 0,
	fontFamily: 'Menlo, Monaco, "SF Mono", Consolas, "DejaVu Sans Mono", monospace',
	fontSize: board_controls.font_of(board_controls.zoom_of(stored())),
	theme: { background: '#000000' },
})
const fit = new FitAddon.FitAddon()
const notice = document.getElementById('notice')
const board = document.getElementById('board')
let socket
let last_size

terminal.loadAddon(fit)
// The board counts an emoji as two cells, as Unicode 11's widths do; xterm.js's own table counts one.
terminal.loadAddon(new Unicode11Addon.Unicode11Addon())
terminal.unicode.activeVersion = '11'
terminal.open(board)
// A tap on the terminal focuses its hidden textarea, which on a phone or a tablet would raise the
// on-screen keyboard over the board: there the textarea asks for none. It stays focusable, so a
// hardware keyboard still types. A mouse-and-keyboard machine is left as it is, its IME with it.
if (matchMedia('(pointer: coarse)').matches) terminal.textarea?.setAttribute('inputmode', 'none')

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

// The board drawn here unless the address asks for the server's drawing (\`?server\`).
const client = new URLSearchParams(location.search).has('server') ? undefined : window.josh_run_board
const audio = client?.audio ?? board_audio

function send(message) {
	if (client !== undefined) {
		client.send(message)

		return
	}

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
	if (typeof message.scale === 'number') kept.scale = message.scale

	try {
		localStorage.setItem(STORE_KEY, JSON.stringify(kept))
	} catch {
		// the board is drawn without keeping anything
	}
}

// What the board starts from: what this browser kept, but the text size, which is the page's alone.
function kept_for_board() {
	const kept = stored()

	if (kept === undefined) return undefined
	const { zoom, scale, ...rest } = kept

	return rest
}

// The first size of a connection carries what this browser kept, which the board starts from; a later
// one is said only where it differs from the last said, so a window and its viewport resizing together
// say one size.
function report_size(is_first) {
	// A board drawn here fits its terminal itself and reads the size at its next redraw, asked now.
	if (client !== undefined) {
		fit.fit()
		client.resized()

		return
	}

	const size = fit.proposeDimensions()

	if (size === undefined) return
	const said = size.cols + 'x' + size.rows

	if (!is_first && said === last_size) return
	last_size = said
	send({ type: 'size', columns: size.cols, rows: size.rows, stored: is_first ? kept_for_board() : undefined })
}

// The text size, a percentage, sets the terminal's font size: kept here, and the size the window now
// fits said to the board, which lays itself out again.
function set_zoom(percent) {
	terminal.options.fontSize = board_controls.font_of(percent)
	keep({ scale: percent })
	report_size(false)
}

// The terminal fills what of the window is in sight — less while an on-screen keyboard is up or a
// phone's address bar shows — and the board is told the size that fits it.
function fit_viewport() {
	board.style.height = visualViewport.height + 'px'
	report_size(false)
}

const CONTROLS = {
	open: (message) => board_links.open(message.url),
	pong: (message) => board_stats?.pong(message.at),
	save: keep,
	sound: (message) => board_audio.take(message),
	state: (message) => board_controls.state(message),
	// A size is queued behind the bytes already written, so it lands between the frames the board sent
	// it between.
	size: (message) => terminal.write('', () => terminal.resize(message.columns, message.rows)),
}

function control(message) {
	if (Object.hasOwn(CONTROLS, message.type)) CONTROLS[message.type](message)
}

// A board drawn here reads its keys off the terminal itself.
function typed(data) {
	if (client !== undefined) return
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
// The buttons' presses — the sound switch, a theme, demo mode — work a board drawn here directly: the
// server draws none of its looks.
board_controls.attach({
	send: client === undefined ? send : client.press,
	set_zoom,
	zoom: board_controls.zoom_of(stored()),
	audio,
	focus: () => terminal.focus(),
	// A play key's button types its key as the keyboard would, into the terminal the keys are read off.
	key: (data) => terminal.input(data, true),
})
addEventListener('resize', () => report_size(false))
if (window.visualViewport !== undefined && window.visualViewport !== null) {
	visualViewport.addEventListener('resize', fit_viewport)
}
// Nothing connects before the splash is passed: the gesture that passes it lets the page sound, and
// the board is asked for only then, so its opening is heard. A reconnect is this page's own retry.
board_splash.wait(() => {
	audio.unlock()
	if (client === undefined) connect()
	else start_client()
	terminal.focus()
})

// The board drawn here: the page's terminal, storage, bar, links, buttons and stats handed to it.
function start_client() {
	fit.fit()
	client.start({
		terminal,
		socket_url: (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host,
		store: { key: STORE_KEY, version: STORE_VERSION },
		notice: (is_shown) => { notice.hidden = !is_shown },
		stopped: (reason) => {
			notice.textContent = 'run:board stopped drawing here: ' + reason + ' — reload the page (details in the console)'
			notice.hidden = false
		},
		open: (url) => board_links.open(url),
		state: (message) => board_controls.state(message),
		stats: board_stats,
	})
}
</script>
</body>
</html>
`

// joshuafolkken/kit#9182: the page, loading the board's browser bundle from `bundle_path` — a name that
// carries a digest of the bundle, so a browser keeps it until it changes. The page draws the board in
// the browser (`run-board-web-main.ts`) unless its address says `?server`, which keeps the board drawn
// on the server and streamed as bytes (`run-board-serve-view.ts`).
function page_of(bundle_path: string): string {
	return PAGE.replace(BUNDLE_SLOT, () => bundle_path)
}

const run_board_serve_page = { BOARD_INSET, STORE_KEY, page_of }

export { run_board_serve_page }
