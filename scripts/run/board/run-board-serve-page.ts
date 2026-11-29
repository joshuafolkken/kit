// joshuafolkken/kit#9182: the page a served board is watched on. xterm.js draws the bytes the board
// writes, so the browser and the terminal share one renderer and a theme added to one is on both.
//
// The socket carries the board's bytes as binary messages and one control message as text — the size
// the board is drawn at from here on — applied in turn with the bytes around it. The page sends the
// size its window fits and the keys typed; it never resizes its terminal on its own word, so every
// viewer draws the board at the size the board has.

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>josh run:board</title>
<link rel="stylesheet" href="/xterm.css">
<style>
html, body { height: 100%; margin: 0; background: #000; overflow: hidden; }
#board { height: 100%; }
</style>
</head>
<body>
<div id="board"></div>
<script src="/xterm.js"></script>
<script src="/addon-fit.js"></script>
<script src="/addon-webgl.js"></script>
<script>
const RETRY_MS = 1000
const terminal = new Terminal({
	allowProposedApi: true,
	cursorBlink: false,
	scrollback: 0,
	fontFamily: 'Menlo, Monaco, "SF Mono", Consolas, "DejaVu Sans Mono", monospace',
	fontSize: 14,
	theme: { background: '#000000' },
})
const fit = new FitAddon.FitAddon()
let socket

terminal.loadAddon(fit)
terminal.open(document.getElementById('board'))

// The canvas renderer of the page draws where WebGL is refused or lost.
try {
	const webgl = new WebglAddon.WebglAddon()

	webgl.onContextLoss(() => webgl.dispose())
	terminal.loadAddon(webgl)
} catch {}

function send(message) {
	if (socket !== undefined && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}

function report_size() {
	const size = fit.proposeDimensions()

	if (size !== undefined) send({ type: 'size', columns: size.cols, rows: size.rows })
}

// Queued behind the bytes already written, so it lands between the frames the board sent it between.
function resize(message) {
	terminal.write('', () => terminal.resize(message.columns, message.rows))
}

function connect() {
	socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host)
	socket.binaryType = 'arraybuffer'
	socket.addEventListener('open', report_size)
	socket.addEventListener('message', (event) => {
		if (typeof event.data === 'string') resize(JSON.parse(event.data))
		else terminal.write(new Uint8Array(event.data))
	})
	socket.addEventListener('close', () => setTimeout(connect, RETRY_MS))
}

// Both as they are: what the terminal reports as text, and as bytes (a legacy mouse encoding).
terminal.onData((data) => send({ type: 'key', data }))
terminal.onBinary((data) => send({ type: 'key', data }))
addEventListener('resize', report_size)
connect()
terminal.focus()
</script>
</body>
</html>
`

const run_board_serve_page = { PAGE }

export { run_board_serve_page }
