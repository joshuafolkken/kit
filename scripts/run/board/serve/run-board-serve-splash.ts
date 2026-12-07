import { run_board_serve_logo } from './run-board-serve-logo'

// joshuafolkken/kit#9182: the splash a served board's page opens on — the logo and one line, over
// everything. A browser lets a page sound only after a click, a tap or a key in it, so the page asks
// for that one gesture before anything else: the splash is passed only by a click or a tap anywhere on
// it, or by Enter or Space while it holds the focus, and what the page starts on — the audio unlocked,
// then the socket opened — runs inside that gesture's own handler, as iOS asks. The board is therefore
// built with the sound already let through, and its opening plays with its score as a terminal
// launch's does.
//
// It is shown once a page load: a reconnect (the server restarted, the way to it broke) goes through
// the page's own retry, with no splash and no second gesture. Its fade is skipped where the browser
// asks for less motion. The logo is inline SVG (`run-board-serve-logo.ts`), so it needs no route and no
// file beside the bundle.

// The title under the logo, in the board's own monospace, and the smaller line under it that says the
// splash wants a tap.
const SPLASH_TITLE = 'JOSH-KIT'
const SPLASH_LINE = 'Tap or click to start'
// The logo's height: this many pixels at most, this share of the window's shorter side on a small one.
// Its box is all but filled by the white mark, which is so about 168 pixels tall at the most.
const LOGO_MOST_PX = 180
const LOGO_VMIN = 25.5
// The title's size: between these pixels, this share of the window's shorter side between them; and
// the space between its letters, in ems. At its largest it is about as wide as the logo's white mark.
const TITLE_LEAST_PX = 16
const TITLE_MOST_PX = 26
const TITLE_VMIN = 3.7
const TITLE_SPACING_EM = 0.24
// The title's distance under the logo's box, as a share of the logo's height: small, so the title
// reads as one with the logo. The mark ends a little above the box's foot, which adds to it.
const TITLE_GAP = 0.04
// The hint's distance under the title, as a share of the logo's height: the larger of the two, so the
// hint reads as an instruction apart from the logo and its title.
const HINT_GAP = 0.16
const TITLE_SIZE = `clamp(${String(TITLE_LEAST_PX)}px, ${String(TITLE_VMIN)}vmin, ${String(TITLE_MOST_PX)}px)`
const { BOX, LOGO_SVG } = run_board_serve_logo

const SPLASH_STYLE = `
#splash {
	position: fixed; inset: 0; z-index: 20; display: flex; flex-direction: column;
	align-items: center; justify-content: center; box-sizing: border-box; cursor: pointer;
	padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
	background: #000; color: #d8d8d8; opacity: 1; transition: opacity .35s ease-out; outline: none;
	user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent;
	font: 16px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; letter-spacing: .04em;
}
#splash.leaving { opacity: 0; pointer-events: none; }
#splash[hidden] { display: none; }
#splash { --logo: min(${String(LOGO_MOST_PX)}px, ${String(LOGO_VMIN)}vmin); }
#splash svg { height: var(--logo); width: calc(var(--logo) * ${String(BOX.width)} / ${String(BOX.height)}); flex: none; }
#splash p { margin: 0; white-space: nowrap; }
#splash #splash-title { margin-top: calc(var(--logo) * ${String(TITLE_GAP)}); }
#splash #splash-hint { margin-top: calc(var(--logo) * ${String(HINT_GAP)}); }
#splash-title {
	color: #fff; font: 700 ${TITLE_SIZE}/1.1 Menlo, Monaco, "SF Mono", Consolas, "DejaVu Sans Mono", monospace;
	letter-spacing: ${String(TITLE_SPACING_EM)}em; margin-right: -${String(TITLE_SPACING_EM)}em;
}
#splash-hint { color: #9a9a9a; font-size: clamp(12px, 3.6vmin, 16px); }
#splash:focus-visible #splash-hint { text-decoration: underline; }
@media (prefers-reduced-motion: reduce) { #splash { transition: none; } }
`

const SPLASH_HTML = `<div id="splash" role="button" tabindex="0" aria-label="${SPLASH_TITLE} — ${SPLASH_LINE.toLowerCase()}">
${LOGO_SVG}
<p id="splash-title">${SPLASH_TITLE}</p>
<p id="splash-hint">${SPLASH_LINE}</p>
</div>`

// `board_splash.wait(begin)`: `begin` is run once, inside the gesture that passes the splash.
// `board_splash.skip()`: the splash is hidden at once, where the page has nothing to start (no bundle),
// so its notice is not covered by a splash no click passes.
const SPLASH_SCRIPT = `
const board_splash = (() => {
	const splash = document.getElementById('splash')
	const FADE_MS = 350
	let begin

	function gone() {
		splash.hidden = true
	}

	function pass(event) {
		if (begin === undefined) return
		const start = begin

		begin = undefined
		event.preventDefault()
		start()
		splash.classList.add('leaving')
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) gone()
		else setTimeout(gone, FADE_MS)
	}

	function wait(start) {
		begin = start
		splash.addEventListener('click', pass)
		splash.addEventListener('keydown', (event) => {
			if (event.key === 'Enter' || event.key === ' ') pass(event)
		})
		splash.focus()
	}

	return { wait, skip: gone }
})()
`

const run_board_serve_splash = {
	SPLASH_HTML,
	SPLASH_LINE,
	SPLASH_SCRIPT,
	SPLASH_STYLE,
	SPLASH_TITLE,
}

export { run_board_serve_splash }
