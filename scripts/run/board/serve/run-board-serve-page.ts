// joshuafolkken/kit#9182: the page a served board is watched on. The board's own code runs here (the
// bundle, `run-board-web-main.ts`) and draws into xterm.js, so the browser and the terminal share one
// renderer and a theme added to one is on both. The socket carries the rounds the server reads; the
// page sends nothing but `draw`, and a ping under `?stats` (`run-board-serve-stats.ts`).
//
// The page's buttons (`run-board-serve-controls.ts`) work the board drawn here directly. The text size
// they set is the terminal's font size, kept with the rest and read by the page alone.
//
// The folds, the theme and the sound switch are this browser's own: kept in its `localStorage` under
// `STORE_KEY` (`run-board-web-store.ts`), beside the text size. The size is never kept. Content of
// another `version` is read as nothing kept, and a browser that refuses the storage (private mode)
// draws the board without keeping anything.

import { run_board_frame_pace } from '#scripts/run/board/run-board-frame-pace'
import { run_board_web_process } from '#scripts/run/board/web/run-board-web-process'
import { run_board_serve_controls } from './run-board-serve-controls'
import { run_board_serve_icons } from './run-board-serve-icons'
import { run_board_serve_link } from './run-board-serve-link'
import { run_board_serve_splash } from './run-board-serve-splash'
import { run_board_serve_stats } from './run-board-serve-stats'
import { run_board_serve_xterm, type Xterm } from './run-board-serve-xterm'

type XtermTags = Pick<Xterm, 'scripts' | 'style'>
// The server's settings the board's bundle reads as its `process.env` (`run-board-web-process.ts`), set
// on the window before the bundle runs: the frame ceiling, as the server resolved it, so a page draws at
// the terminal board's own. It rides in the page, not in the socket's `hello` (`launch`), because the
// frame pace is a constant the bundle computes as it loads, before any socket opens, and it is the
// same for every client of this server. A page left open across a restart with another ceiling keeps
// the one it loaded with until it is loaded again.
const PAGE_ENV_SCRIPT = `globalThis.${run_board_web_process.PAGE_ENV} = ${JSON.stringify({
	[run_board_frame_pace.MAX_FPS_ENV]: String(run_board_frame_pace.MAX_FPS),
})}`
const STORE_KEY = 'josh-run-board'
// The version of what a page keeps; content of another version is read as nothing kept.
const STORE_VERSION = 1
// Said where the page has no board to draw: the server found no browser bundle built.
const NO_BUNDLE_NOTICE =
	'run:board has no browser bundle here — run pnpm build, then reload the page'
// The even inset around the terminal, inside the safe area, so no text touches the window's edge. It is
// the terminal element's padding, which the fit addon takes off before it counts the columns and rows,
// so the size the board is drawn at is the padded one.
const BOARD_INSET = '12px'
const INSET_STYLE = `#board .xterm {
	padding: calc(${BOARD_INSET} + env(safe-area-inset-top, 0px)) calc(${BOARD_INSET} + env(safe-area-inset-right, 0px))
		calc(${BOARD_INSET} + env(safe-area-inset-bottom, 0px)) calc(${BOARD_INSET} + env(safe-area-inset-left, 0px));
	height: 100%; box-sizing: border-box; background: #000;
}`

// The notice bar's two states as the board says them (`run-board-web-ports.ts` → `Page.notice`): the
// socket lost with no word from the server, in the alarm's red, and the server stopped cleanly, in a
// calm dim slate under the board's held ending.
const LOST_NOTICE = 'run:board is not running here — retrying…'
const STOPPED_NOTICE = 'run:board has stopped — it starts again here when the server is back'
const CALM_BACKGROUND = '#2b3038'
const CALM_TEXT = '#b4bcc8'

const BUNDLE_SLOT = '%BUNDLE%'
const WORKER_SLOT = '%WORKER%'
const HEAD_SLOT = '%HEAD%'
const STYLE_SLOT = '%XTERM_STYLE%'
const SCRIPTS_SLOT = '%XTERM_SCRIPTS%'

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${run_board_serve_icons.NAME}</title>
${HEAD_SLOT}
${STYLE_SLOT}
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
#notice.calm { background: ${CALM_BACKGROUND}; color: ${CALM_TEXT}; }
</style>
</head>
<body>
<div id="board"></div>
<div id="notice" hidden>${LOST_NOTICE}</div>
${run_board_serve_link.LINK_HTML}
${run_board_serve_controls.CONTROLS_HTML}
${run_board_serve_splash.SPLASH_HTML}
${SCRIPTS_SLOT}
<script>${PAGE_ENV_SCRIPT}</script>
<script src="${BUNDLE_SLOT}"></script>
<script>${run_board_serve_stats.STATS_SCRIPT}</script>
<script>${run_board_serve_link.LINK_SCRIPT}</script>
<script>${run_board_serve_controls.CONTROLS_SCRIPT}</script>
<script>${run_board_serve_splash.SPLASH_SCRIPT}</script>
<script>
const STORE_KEY = '${STORE_KEY}'
const STORE_VERSION = ${String(STORE_VERSION)}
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

terminal.loadAddon(fit)
// The cells each character takes are the board's own count, which the bundle sets as it starts
// (\`run-board-web-widths.ts\`); \`allowProposedApi\` lets it.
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

// The board drawn here (\`run-board-web-main.ts\`); none where the server has no bundle built.
const client = window.josh_run_board

// What this browser kept, nothing where it kept none, another version's, or refuses the storage.
function stored() {
	try {
		const kept = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null')

		return kept !== null && kept.version === STORE_VERSION ? kept : undefined
	} catch {
		return undefined
	}
}

// The text size, beside what is kept already.
function keep_scale(percent) {
	try {
		localStorage.setItem(STORE_KEY, JSON.stringify({ ...stored(), version: STORE_VERSION, scale: percent }))
	} catch {
		// the board is drawn without keeping anything
	}
}

// The terminal fitted to what of the window it has; the board reads the size at its next redraw,
// asked for now.
function refit() {
	fit.fit()
	client.resized()
}

// The text size, a percentage, sets the terminal's font size: kept here, and the board laid out again
// at the size the window now fits.
function set_zoom(percent) {
	terminal.options.fontSize = board_controls.font_of(percent)
	keep_scale(percent)
	refit()
}

// The terminal fills what of the window is in sight — less while an on-screen keyboard is up or a
// phone's address bar shows — and the board is drawn at the size that fits it.
function fit_viewport() {
	board.style.height = visualViewport.height + 'px'
	refit()
}

// The board drawn here, once the splash is passed: the gesture that passes it lets the page sound, and
// the board starts only then, so its opening is heard. Its socket opens and takes the rounds while the
// splash still shows, so the click waits on no network. The buttons' presses — the sound switch, a
// theme, demo mode, the power — work it directly.
function attach_client() {
	board_stats?.attach(terminal, client.send)
	board_controls.attach({
		send: client.press,
		set_zoom,
		zoom: board_controls.zoom_of(stored()),
		audio: client.audio,
		focus: () => terminal.focus(),
		// A play key's button types its key as the keyboard would, into the terminal the keys are read off.
		key: (data) => terminal.input(data, true),
	})
	addEventListener('resize', refit)
	if (window.visualViewport !== undefined && window.visualViewport !== null) {
		visualViewport.addEventListener('resize', fit_viewport)
	}
	client.open(page_ports)
	board_splash.wait(() => {
		board_stats?.passed()
		client.audio.unlock()
		start_client()
		terminal.focus()
	})
}

// The notice bar: the alarm where the socket is lost, the calm word where the server stopped cleanly,
// hidden at 'none'.
const NOTICES = { lost: '${LOST_NOTICE}', stopped: '${STOPPED_NOTICE}' }

function show_notice(shown) {
	notice.hidden = shown === 'none'
	if (shown === 'none') return
	notice.textContent = NOTICES[shown]
	notice.classList.toggle('calm', shown === 'stopped')
}

// No bundle, no board: the notice says why, over a page that draws nothing.
function no_client() {
	// No splash covers the notice: no click could pass it.
	board_splash.skip()
	notice.textContent = '${NO_BUNDLE_NOTICE}'
	notice.hidden = false
}

// The page's terminal, storage, bar, links, buttons and stats, handed to the board.
const page_ports = {
	terminal,
	socket_url: (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host,
	store: { key: STORE_KEY, version: STORE_VERSION },
	notice: show_notice,
	stopped: (reason) => {
		notice.classList.remove('calm')
		notice.textContent = 'run:board stopped drawing here: ' + reason + ' — reload the page (details in the console)'
		notice.hidden = false
	},
	open: (url) => board_links.open(url),
	state: (message) => board_controls.state(message),
	// The power button's quit, its ending played: the page anew, back at its splash.
	reload: () => location.reload(),
	stats: board_stats,
	// The sound preparer's worker script (\`run-board-web-sound-prepare.ts\`); none where none is built.
	worker_url: ${WORKER_SLOT},
}

if (client === undefined) no_client()
else attach_client()

// The board started, the terminal fitted to the window first.
function start_client() {
	fit.fit()
	client.start(page_ports)
}
</script>
</body>
</html>
`

// joshuafolkken/kit#9182: the page, loading the board's browser bundle from `bundle_path` — a name that
// carries a digest of the bundle, so a browser keeps it until it changes. joshuafolkken/kit#9349: its
// `<head>` points at the manifest and icons `head` names (`run-board-serve-icons.ts`). xterm.js's files
// are loaded by the tags `xterm` carries, under their digests' names too (`run-board-serve-xterm.ts`).
// The board starts its sound worker from `worker_path`, a digested name as well, by its first ask;
// with none the page plays only the sounds its store holds.
function page_of(
	bundle_path: string,
	head: string,
	xterm: XtermTags = run_board_serve_xterm.NO_XTERM,
	worker_path?: string,
): string {
	return PAGE.replace(HEAD_SLOT, () => head)
		.replace(STYLE_SLOT, () => xterm.style)
		.replace(SCRIPTS_SLOT, () => xterm.scripts)
		.replace(BUNDLE_SLOT, () => bundle_path)
		.replace(WORKER_SLOT, () =>
			worker_path === undefined ? 'undefined' : JSON.stringify(worker_path),
		)
}

const run_board_serve_page = { STORE_KEY, page_of }

export { run_board_serve_page }
