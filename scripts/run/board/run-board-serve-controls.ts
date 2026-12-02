import { run_board_serve_demo_keys } from './run-board-serve-demo-keys'
import { run_board_theme_run } from './run-board-theme-run'

// joshuafolkken/kit#9182: the buttons of a served board's page, at its bottom right — the theme, the
// sound, the text size, the full screen and the power — for a browser that has no keys to press (a
// phone, a tablet). They are HTML over the terminal, never bytes in it, and work the board by its own
// switches: the sound, the theme and the power through the board's controls (`run-board-keys.ts` →
// `Controls`), so a button and its key are one switch, and what a button shows is only ever what the
// board drawn in the page says (`state`) — the state it starts in, a key's change and the button's own
// alike. The power is Ctrl-C's switch: the theme shown plays its ending, and the page then loads anew,
// back at its splash.
//
// The text size sits in the corner, and above its right end stand, top to bottom, the sound, the full
// screen, the theme and the power; the theme's menu opens to the left of that column, its foot level
// with the theme's. Touch first: nothing waits on a hover. The buttons are
// always there, dimmed (`IDLE_OPACITY`) so the board reads through them, and whole while a mouse is
// within the group's box, for a few seconds after a tap on one of them, while one is focused and
// while the menu is open — a pointer elsewhere on the board leaves them dim. Each is 44 CSS px, inside
// the screen's safe area; only the buttons take a click, the rest of the box is the board's. A tap never moves the focus, so it neither takes
// the keys from the terminal nor opens an on-screen keyboard; a button worked from a keyboard hands the
// focus back to the terminal.
//
// The theme opens a menu of the board's own themes (`run-board-theme-run.ts` → `THEME_VALUES`, none
// among them), closed by a pick, Esc — which then is not the board's — or a touch outside. The sound
// button's tap is also what lets the browser sound at all (`run-board-web-audio.ts`): while the
// switch is on and the browser has not let the page sound yet, the button is dashed and its tap only
// unlocks. The menu's last entry, under a rule, is demo mode: entered and left as by its key, marked
// while the board is in it. The text size is a percentage as a browser's zoom is, of fourteen steps,
// and sets the terminal's font size; it is kept in this browser beside the theme as `scale` (an
// earlier `zoom` in pixels is not read); the terminal is fitted again and the board laid out anew.
// Full screen is offered only where the browser has it, and follows `fullscreenchange`.

// How much of the buttons shows while nobody is at them — the one number to turn for their idle look.
const IDLE_OPACITY = 0.25
// The same where the main pointer cannot hover or is a finger: nothing reveals the buttons there, so
// they show more of themselves while idle.
const IDLE_OPACITY_TOUCH = 0.6
const NO_THEME_LABEL = 'none'
const THEMES = run_board_theme_run.THEME_VALUES.map((value) => ({
	value,
	label: value === '' ? NO_THEME_LABEL : value,
}))

const CONTROLS_STYLE = `
#controls {
	position: fixed; z-index: 12; display: flex; flex-direction: column; gap: 8px; align-items: flex-end;
	right: calc(8px + env(safe-area-inset-right, 0px)); bottom: calc(8px + env(safe-area-inset-bottom, 0px));
	opacity: ${String(IDLE_OPACITY)}; transition: opacity .2s; touch-action: manipulation;
	user-select: none; -webkit-user-select: none; pointer-events: none;
}
@media (hover: none), (pointer: coarse) { #controls { opacity: ${String(IDLE_OPACITY_TOUCH)}; } }
#controls.awake, #controls.open, #controls:focus-within { opacity: 1; }
@media (prefers-reduced-motion: reduce) { #controls { transition: none; } }
#controls button, #theme-menu { pointer-events: auto; }
#controls-column { display: flex; flex-direction: column; gap: 8px; align-items: flex-end; }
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
#theme-menu {
	position: absolute; right: 52px; bottom: 104px; display: flex; flex-direction: column; min-width: 168px;
	max-height: calc(100vh - 136px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
	max-height: calc(100dvh - 136px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
	overflow: hidden; background: rgba(0, 0, 0, .94); border: 1px solid rgba(255, 255, 255, .65); border-radius: 8px;
}
#theme-list {
	display: flex; flex-direction: column; flex: 1 1 auto; min-height: 44px; overflow-y: auto;
	-webkit-overflow-scrolling: touch; scrollbar-width: thin; scrollbar-color: rgba(255, 255, 255, .6) transparent;
}
#theme-list::-webkit-scrollbar { width: 6px; }
#theme-list::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, .6); border-radius: 3px; }
#theme-menu button {
	position: relative; flex: none; border: 0; border-radius: 0; background: none; text-align: left;
	padding: 0 14px 0 34px;
}
#theme-menu button[aria-checked="true"] { background: rgba(255, 255, 255, .16); }
#theme-menu button[aria-checked="true"]::before { content: '✓'; position: absolute; left: 12px; }
#theme-menu #demo-item { border-top: 1px solid rgba(255, 255, 255, .65); }
#theme-menu { z-index: 1; }
#power-button svg { display: block; width: 18px; height: 18px; margin: 0 auto; }
${run_board_serve_demo_keys.DEMO_KEYS_STYLE}`

// Demo mode's play keys beside the column's buttons above the power — the sound, the full screen and
// the theme — its last row beside the theme; the power's row has none.
const KEYED_ROWS = 3
const [BESIDE_SOUND = '', BESIDE_FULL = '', BESIDE_THEME = ''] =
	run_board_serve_demo_keys.rows_beside(KEYED_ROWS)

// The power glyph drawn in the button's own color: U+23FB is not sure to be in the page's fonts.
const POWER_ICON =
	'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v9"></path><path d="M6.3 6.3a8 8 0 1 0 11.4 0"></path></svg>'

const CONTROLS_HTML = `<div id="controls" role="toolbar" aria-label="Board controls">
<div id="theme-menu" role="menu" aria-label="Theme" hidden><div id="theme-list" role="none"></div></div>
<div id="controls-column">
<div class="controls-row">${BESIDE_SOUND}<button id="sound-button" type="button" aria-label="Sound" aria-pressed="false">&#9835;</button></div>
<div class="controls-row" id="fullscreen-row">${BESIDE_FULL}<button id="fullscreen-button" type="button" aria-label="Full screen" aria-pressed="false" hidden>&#10530;</button></div>
<div class="controls-row">${BESIDE_THEME}<button id="theme-button" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Theme">&#9680;</button></div>
<div class="controls-row"><button id="power-button" type="button" aria-label="Power">${POWER_ICON}</button></div>
</div>
<div id="zoom" role="group" aria-label="Text size">
<button id="zoom-out" type="button" aria-label="Smaller text">&minus;</button>
<button id="zoom-value" type="button" aria-label="Reset text size"></button>
<button id="zoom-in" type="button" aria-label="Larger text">+</button>
</div>
</div>`

// `board_controls.zoom_of(kept)` is the font size the page's terminal starts at; `attach(ports)` wires
// the buttons to the page — `send`, `focus`, `set_zoom(size)` and the audio — and `state(message)` is
// what the board says they show.
const CONTROLS_SCRIPT = `
const board_controls = (() => {
	const THEMES = ${JSON.stringify(THEMES)}
	// The text sizes, as a browser's zoom names them: percent of the usual font size, these and no
	// others. The font size is the exact share — xterm.js takes a fractional one as it is — so every
	// step is its own size; rounded to whole pixels, 75 and 80 would be one.
	const STEPS = [33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300]
	const USUAL = 100
	const USUAL_FONT_PX = 14
	const AWAKE_MS = 3000
	const by_id = (id) => document.getElementById(id)
	const root = by_id('controls')
	const menu = by_id('theme-menu')
	// The themes scroll where the window is too short for them all; demo mode's entry, under them, is
	// outside what scrolls, so it is in sight whenever the menu is open.
	const list = by_id('theme-list')
	const theme_button = by_id('theme-button')
	const sound_button = by_id('sound-button')
	const zoom_value = by_id('zoom-value')
	const full_button = by_id('fullscreen-button')
	const full_row = by_id('fullscreen-row')
	const demo_item = document.createElement('button')
	const shown = { theme: '', is_demo: false, effect: '', sound: true, zoom: USUAL }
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

	function is_within(element, event) {
		const box = element.getBoundingClientRect()

		return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom
	}

	// The whole group is bright while a mouse is within its box — the gaps between the buttons and the
	// open menu are its area — and dim again as it leaves; a mouse moving elsewhere on the board changes
	// nothing. Only the buttons take a click: the empty part of the box is the board's.
	function hovered(event) {
		if (event.pointerType === 'touch') return
		clearTimeout(asleep)
		root.classList.toggle('awake', is_within(root, event) || (!menu.hidden && is_within(menu, event)))
	}

	// A touch has no hover: a tap on a control keeps the group bright for a few seconds after the last
	// one, so the next tap is easy; a tap elsewhere does not brighten it.
	function touched(event) {
		if (event.pointerType !== 'touch') return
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
		for (const item of list.children) item.setAttribute('aria-checked', String(item.dataset.value === shown.theme))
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

	// Demo mode's play keys, shown while the board is in it, the one it last played pressed. Where full
	// screen is not offered its row still holds the upper keys, over the lower ones, and is gone with them
	// out of demo mode.
	function draw_demo() {
		for (const group of root.querySelectorAll('.demo-keys')) group.hidden = !shown.is_demo
		for (const key of root.querySelectorAll('.demo-keys button')) {
			key.setAttribute('aria-pressed', String(shown.is_demo && key.dataset.key === shown.effect))
		}
		full_row.hidden = full_button.hidden && !shown.is_demo
		full_row.classList.toggle('no-full', full_button.hidden)
	}

	function close_menu() {
		if (menu.hidden) return
		menu.hidden = true
		root.classList.remove('open')
		theme_button.setAttribute('aria-expanded', 'false')
		ports?.focus()
	}

	// Opened with the theme shown in sight, where the list scrolls.
	function open_menu() {
		menu.hidden = false
		root.classList.add('open')
		for (const item of list.children) {
			if (item.dataset.value === shown.theme) item.scrollIntoView?.({ block: 'nearest' })
		}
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
		'power-button': () => ports.send({ type: 'quit' }),
	}

	function tapped(event) {
		const button = event.target.closest('button')

		if (button === null || ports === undefined) return
		// A tap outside the open menu only closes it, a play key's under it included.
		if (!menu.hidden && !menu.contains(button) && button !== theme_button) close_menu()
		else if (menu.contains(button)) {
			ports.send(button === demo_item ? { type: 'demo' } : { type: 'theme', value: button.dataset.value })
			close_menu()
		} else if (button.dataset.key !== undefined) ports.key(button.dataset.key)
		else TAPS[button.id]?.()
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
			list.append(item)
		}

		// Demo mode is no theme: last in the menu, under a rule, nearest the button it opened from.
		demo_item.type = 'button'
		demo_item.id = 'demo-item'
		demo_item.setAttribute('role', 'menuitemcheckbox')
		demo_item.textContent = 'demo'
		menu.append(demo_item)

		full_button.hidden = document.fullscreenEnabled !== true
		draw_demo()
		// A tap or a click on a button leaves the focus where it was.
		root.addEventListener('pointerdown', (event) => {
			event.preventDefault()
			touched(event)
		})
		root.addEventListener('mousedown', (event) => event.preventDefault())
		root.addEventListener('click', tapped)
		addEventListener('pointermove', hovered, true)
		document.documentElement.addEventListener('pointerleave', () => root.classList.remove('awake'))
		addEventListener('pointerdown', (event) => {
			if (!root.contains(event.target)) close_menu()
		}, true)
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
	}

	// What the board says the buttons show: the theme, the sound switch, or both.
	function state(message) {
		if (typeof message.theme === 'string') shown.theme = message.theme
		if (typeof message.demo === 'boolean') shown.is_demo = message.demo
		if (typeof message.effect === 'string') shown.effect = message.effect
		if (typeof message.sound === 'boolean') shown.sound = message.sound
		draw_theme()
		draw_sound()
		draw_demo()
	}

	return { attach, state, zoom_of, font_of }
})()
`

const run_board_serve_controls = { CONTROLS_HTML, CONTROLS_SCRIPT, CONTROLS_STYLE }

export { run_board_serve_controls }
