import { run_board_theme_run } from './run-board-theme-run'

// joshuafolkken/kit#9182: the buttons of a served board's page, at its bottom right — the theme, the
// sound, the text size and the full screen — for a browser that has no keys to press (a phone, a
// tablet). They are HTML over the terminal, never bytes in it, and work the board by its own switches:
// the sound and the theme through the view's controls (`run-board-keys.ts` → `Controls`), so a button
// and its key are one switch, and what a button shows is only ever what the view says in a `state`
// message — the state restored as the page connects, a key's change and the button's own alike.
//
// Touch first: nothing waits on a hover. The buttons are always there, dimmed so the board reads
// through them, and whole for a few seconds after any touch or pointer move and while one is focused.
// Each is 44 CSS px, inside the screen's safe area. A tap never moves the focus, so it neither takes
// the keys from the terminal nor opens an on-screen keyboard; a button worked from a keyboard hands the
// focus back to the terminal.
//
// The theme opens a menu of the board's own themes (`run-board-theme-run.ts` → `THEME_VALUES`, none
// among them), closed by a pick, Esc — which then is not the board's — or a touch outside. The sound
// button's tap is also what lets the browser sound at all (`run-board-serve-audio.ts`): while the
// switch is on and the browser has not let the page sound yet, the button is dashed and its tap only
// unlocks. The menu's last entry, under a rule, is demo mode: entered and left as by its key, marked
// while the view is in it. The text size is a percentage as a browser's zoom is, of eleven steps,
// and sets the terminal's font size; it is kept in this browser beside the theme as `scale` (an
// earlier `zoom` in pixels is not read); the terminal is fitted again and the board laid out anew.
// Full screen is offered only where the browser has it, and follows `fullscreenchange`.

const NO_THEME_LABEL = 'none'
const THEMES = run_board_theme_run.THEME_VALUES.map((value) => ({
	value,
	label: value === '' ? NO_THEME_LABEL : value,
}))

const CONTROLS_STYLE = `
#controls {
	position: fixed; z-index: 12; display: flex; gap: 8px; align-items: flex-end;
	right: calc(8px + env(safe-area-inset-right, 0px)); bottom: calc(8px + env(safe-area-inset-bottom, 0px));
	opacity: .45; transition: opacity .25s; touch-action: manipulation; user-select: none; -webkit-user-select: none;
}
#controls.awake, #controls:focus-within { opacity: 1; }
#controls button {
	min-width: 44px; height: 44px; padding: 0 10px; border-radius: 8px; cursor: pointer;
	background: rgba(0, 0, 0, .78); color: #fff; border: 1px solid rgba(255, 255, 255, .65);
	font: 17px/1 system-ui, -apple-system, "Segoe UI", sans-serif;
}
#controls button:disabled { opacity: .35; cursor: default; }
#controls button[hidden], #theme-menu[hidden] { display: none; }
#sound-button[aria-pressed="false"] { text-decoration: line-through; color: #aaa; }
#sound-button.locked { border-style: dashed; }
#zoom { display: flex; gap: 0; }
#zoom button { border-radius: 0; margin-left: -1px; }
#zoom button:first-child { border-radius: 8px 0 0 8px; margin-left: 0; }
#zoom button:last-child { border-radius: 0 8px 8px 0; }
#theme { position: relative; }
#theme-menu {
	position: absolute; right: 0; bottom: 52px; display: flex; flex-direction: column; min-width: 168px;
	max-height: min(60vh, 440px); overflow-y: auto; -webkit-overflow-scrolling: touch;
	background: rgba(0, 0, 0, .94); border: 1px solid rgba(255, 255, 255, .65); border-radius: 8px;
}
#theme-menu button { flex: none; border: 0; border-radius: 0; background: none; text-align: left; padding: 0 14px 0 34px; }
#theme-menu button[aria-checked="true"] { background: rgba(255, 255, 255, .16); }
#theme-menu button[aria-checked="true"]::before { content: '\\2713'; position: absolute; left: 12px; }
#theme-menu #demo-item { border-top: 1px solid rgba(255, 255, 255, .65); }
`

const CONTROLS_HTML = `<div id="controls" role="toolbar" aria-label="Board controls">
<div id="theme">
<div id="theme-menu" role="menu" aria-label="Theme" hidden></div>
<button id="theme-button" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Theme">&#9680;</button>
</div>
<button id="sound-button" type="button" aria-label="Sound" aria-pressed="false">&#9835;</button>
<div id="zoom" role="group" aria-label="Text size">
<button id="zoom-out" type="button" aria-label="Smaller text">&minus;</button>
<button id="zoom-value" type="button" aria-label="Reset text size"></button>
<button id="zoom-in" type="button" aria-label="Larger text">+</button>
</div>
<button id="fullscreen-button" type="button" aria-label="Full screen" aria-pressed="false" hidden>&#10530;</button>
</div>`

// `board_controls.zoom_of(kept)` is the font size the page's terminal starts at; `attach(ports)` wires
// the buttons to the page — `send`, `focus`, `set_zoom(size)` and the audio — and `state(message)` is
// what the view says they show.
const CONTROLS_SCRIPT = `
const board_controls = (() => {
	const THEMES = ${JSON.stringify(THEMES)}
	// The text sizes, as a browser's zoom names them: percent of the usual font size, these and no
	// others. The font size is the exact share — xterm.js takes a fractional one as it is — so every
	// step is its own size; rounded to whole pixels, 75 and 80 would be one.
	const STEPS = [75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300]
	const USUAL = 100
	const USUAL_FONT_PX = 14
	const AWAKE_MS = 3000
	const by_id = (id) => document.getElementById(id)
	const root = by_id('controls')
	const menu = by_id('theme-menu')
	const theme_button = by_id('theme-button')
	const sound_button = by_id('sound-button')
	const zoom_value = by_id('zoom-value')
	const full_button = by_id('fullscreen-button')
	const demo_item = document.createElement('button')
	const shown = { theme: '', is_demo: false, sound: true, zoom: USUAL }
	let ports
	let asleep

	// A stored size that is no whole number within the bounds is the usual one.
	function zoom_of(kept) {
		return STEPS.includes(kept?.scale) ? kept.scale : USUAL
	}

	// The one place a percentage becomes the terminal's font size.
	function font_of(percent) {
		return (USUAL_FONT_PX * percent) / USUAL
	}

	function wake() {
		root.classList.add('awake')
		clearTimeout(asleep)
		asleep = setTimeout(() => root.classList.remove('awake'), AWAKE_MS)
	}

	function draw_sound() {
		const is_locked = shown.sound && ports !== undefined && ports.audio.is_locked()

		sound_button.setAttribute('aria-pressed', String(shown.sound))
		sound_button.setAttribute('aria-label', shown.sound ? (is_locked ? 'Sound on — tap to let this browser play it' : 'Sound on') : 'Sound off')
		sound_button.classList.toggle('locked', is_locked)
	}

	function draw_theme() {
		for (const item of menu.children) item.setAttribute('aria-checked', String(item.dataset.value === shown.theme))
		demo_item.setAttribute('aria-checked', String(shown.is_demo))
		theme_button.setAttribute('aria-label', 'Theme: ' + (THEMES.find((theme) => theme.value === shown.theme)?.label ?? shown.theme))
	}

	function draw_zoom() {
		zoom_value.textContent = String(shown.zoom) + '%'
		by_id('zoom-out').disabled = shown.zoom === STEPS[0]
		by_id('zoom-in').disabled = shown.zoom === STEPS.at(-1)
	}

	function draw_full() {
		full_button.setAttribute('aria-pressed', String(document.fullscreenElement !== null && document.fullscreenElement !== undefined))
	}

	function close_menu() {
		if (menu.hidden) return
		menu.hidden = true
		theme_button.setAttribute('aria-expanded', 'false')
		ports?.focus()
	}

	function open_menu() {
		menu.hidden = false
		theme_button.setAttribute('aria-expanded', 'true')
	}

	// The tap is the gesture a browser asks for before a page may sound: the audio is unlocked inside
	// it. A switch that is on and was only locked stays on — the tap unlocked it.
	function tap_sound() {
		const was_locked = ports.audio.is_locked()

		ports.audio.unlock()
		if (shown.sound && was_locked) draw_sound()
		else ports.send({ type: 'flip' })
	}

	// The step that many places from the one shown, none past either end.
	function step(by) {
		return STEPS[STEPS.indexOf(shown.zoom) + by] ?? shown.zoom
	}

	function zoom_to(next) {
		if (next === shown.zoom) return
		shown.zoom = next
		draw_zoom()
		ports.set_zoom(next)
	}

	function toggle_full() {
		if (document.fullscreenElement) void document.exitFullscreen()
		else void document.documentElement.requestFullscreen()
	}

	const TAPS = {
		'theme-button': () => (menu.hidden ? open_menu() : close_menu()),
		'sound-button': tap_sound,
		'zoom-out': () => zoom_to(step(-1)),
		'zoom-in': () => zoom_to(step(1)),
		'zoom-value': () => zoom_to(USUAL),
		'fullscreen-button': toggle_full,
	}

	function tapped(event) {
		const button = event.target.closest('button')

		if (button === null || ports === undefined) return
		wake()
		if (button.parentElement === menu) {
			ports.send(button === demo_item ? { type: 'demo' } : { type: 'theme', value: button.dataset.value })
			close_menu()
		} else TAPS[button.id]?.()
		// Worked from a keyboard, the button held the focus: the keys go back to the board.
		if (event.detail === 0 && menu.hidden) ports.focus()
	}

	function attach(given) {
		ports = given
		shown.zoom = given.zoom
		for (const theme of THEMES) {
			const item = document.createElement('button')

			item.type = 'button'
			item.setAttribute('role', 'menuitemradio')
			item.dataset.value = theme.value
			item.textContent = theme.label
			menu.append(item)
		}

		// Demo mode is no theme: last in the menu, under a rule, nearest the button it opened from.
		demo_item.type = 'button'
		demo_item.id = 'demo-item'
		demo_item.setAttribute('role', 'menuitemcheckbox')
		demo_item.textContent = 'demo'
		menu.append(demo_item)

		full_button.hidden = document.fullscreenEnabled !== true
		// A tap or a click on a button leaves the focus where it was.
		root.addEventListener('pointerdown', (event) => event.preventDefault())
		root.addEventListener('mousedown', (event) => event.preventDefault())
		root.addEventListener('click', tapped)
		addEventListener('pointerdown', (event) => {
			wake()
			if (!root.contains(event.target)) close_menu()
		}, true)
		addEventListener('pointermove', wake, true)
		addEventListener('keydown', (event) => {
			if (event.key !== 'Escape' || menu.hidden) return
			event.preventDefault()
			event.stopPropagation()
			close_menu()
		}, true)
		document.addEventListener('fullscreenchange', draw_full)
		given.audio.on_change(draw_sound)
		draw_sound()
		draw_theme()
		draw_zoom()
		draw_full()
		wake()
	}

	// What the view says the buttons show: the theme, the sound switch, or both.
	function state(message) {
		if (typeof message.theme === 'string') shown.theme = message.theme
		if (typeof message.demo === 'boolean') shown.is_demo = message.demo
		if (typeof message.sound === 'boolean') shown.sound = message.sound
		draw_theme()
		draw_sound()
	}

	return { attach, state, zoom_of, font_of }
})()
`

const run_board_serve_controls = { CONTROLS_HTML, CONTROLS_SCRIPT, CONTROLS_STYLE, THEMES }

export { run_board_serve_controls }
