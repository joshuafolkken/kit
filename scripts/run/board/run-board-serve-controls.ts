import { run_board_demo_keys } from './run-board-demo-keys'
import { run_board_serve_controls_style } from './run-board-serve-controls-style'
import { run_board_serve_demo_keys } from './run-board-serve-demo-keys'
import { run_board_theme_run } from './run-board-theme-run'

// joshuafolkken/kit#9182, joshuafolkken/kit#9371: the buttons of a served board's page, at its bottom
// right, for a browser that has no keys to press (a phone, a tablet). They are HTML over the terminal,
// never bytes in it, and work the board by its own switches: the sound, the theme and the power through
// the board's controls (`run-board-keys.ts` → `Controls`), so a button and its key are one switch, and
// what a button shows is only ever what the board drawn in the page says (`state`) — the state it
// starts in, a key's change and the button's own alike. The power is Ctrl-C's switch: the theme shown
// plays its ending, and the page then loads anew, back at its splash.
//
// One button stands in the corner, `⋯`, never dimmed (`run-board-serve-controls-style.ts`). It opens a
// menu of entries named in words — the sound, the full screen, the frame ceiling, the theme, the text
// size and the power. An entry picked closes the menu; the frame ceiling and the text size do not, so
// either can be stepped while watched. The frame ceiling's entry names the one in force, as the board
// says it (`FPS 125`), and steps it to the next of demo mode's stops as demo mode's key does, in demo
// mode or out of it, the board redrawn at once (`run-board-theme-keys.ts` → `controlled`); it changes
// this browser's board alone. A touch
// anywhere outside the menu — the board, or another button — only closes it, as Esc does, which then
// is not the board's. Touch first: nothing waits on a hover. A tap never moves the focus, so it neither
// takes the keys from the terminal nor opens an on-screen keyboard; a button worked from a keyboard
// hands the focus back to the terminal.
//
// The theme entry pins the themes open over the corner: the board's own themes
// (`run-board-theme-run.ts` → `THEME_VALUES`, none among them) and, under a rule, demo mode — entered
// and left as by its key, marked while the board is in it — then demo mode's play keys beside the theme
// button. A pick there changes the theme and leaves them open, a touch elsewhere leaves them open, and
// only the theme button puts them away. The sound entry's tap is also what lets the browser sound at
// all (`run-board-web-audio.ts`): while the switch is on and the browser has not let the page sound
// yet, the entry says so and its tap only unlocks. The text size is a percentage as a browser's zoom
// is, of fourteen steps, and sets the terminal's font size; it is kept in this browser beside the theme
// as `scale` (an earlier `zoom` in pixels is not read); the terminal is fitted again and the board laid
// out anew. Full screen is offered only where the browser has it, and follows `fullscreenchange`.

const NO_THEME_LABEL = 'none'
const THEMES = run_board_theme_run.THEME_VALUES.map((value) => ({
	value,
	label: value === '' ? NO_THEME_LABEL : value,
}))

// The power glyph drawn in the entry's own color: U+23FB is not sure to be in the page's fonts.
const POWER_ICON =
	'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v9"></path><path d="M6.3 6.3a8 8 0 1 0 11.4 0"></path></svg>'

const THEME_PANEL = `<div id="theme-panel" hidden>
<div id="theme-menu" role="menu" aria-label="Theme"><div id="theme-list" role="none"></div></div>
<div class="controls-row">${run_board_serve_demo_keys.rows_html()}<button id="theme-button" type="button" aria-label="Hide themes" title="Hide themes">&#9680;</button></div>
</div>`

const BOARD_MENU = `<div id="board-menu" role="menu" aria-label="Board" hidden>
<button id="sound-item" type="button" role="menuitemcheckbox" aria-checked="true">&#9835; Sound</button>
<button id="fullscreen-item" type="button" role="menuitemcheckbox" aria-checked="false" hidden>&#10530; Full screen</button>
<button id="fps-item" type="button" role="menuitem"></button>
<button id="theme-item" type="button" role="menuitem">&#9680; Theme</button>
<div id="zoom" role="group" aria-label="Text size"><span id="zoom-label">Text size</span>
<button id="zoom-out" type="button" aria-label="Smaller text">&minus;</button>
<button id="zoom-value" type="button" aria-label="Reset text size"></button>
<button id="zoom-in" type="button" aria-label="Larger text">+</button>
</div>
<button id="power-item" type="button" role="menuitem">${POWER_ICON}Power</button>
</div>`

const CONTROLS_HTML = `<div id="controls" role="toolbar" aria-label="Board controls">
${THEME_PANEL}
${BOARD_MENU}
<button id="more-button" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Menu">&#8943;</button>
</div>`

// `board_controls.zoom_of(kept)` is the font size the page's terminal starts at; `attach(ports)` wires
// the buttons to the page — `send`, `key`, `focus`, `set_zoom(size)` and the audio — and
// `state(message)` is what the board says they show.
const CONTROLS_SCRIPT = `
const board_controls = (() => {
	const THEMES = ${JSON.stringify(THEMES)}
	// Demo mode's smoothness switch (\`run-board-demo-keys.ts\`), pressed by the board's \`is_smooth\`.
	const SMOOTH_KEY = ${JSON.stringify(run_board_demo_keys.SMOOTH_KEY)}
	// Its frame ceiling's key, pressed while the board says the ceiling is switched off the configured one.
	const CEILING_KEY = ${JSON.stringify(run_board_demo_keys.CEILING_KEY)}
	// Its flashes' fade switch, pressed while the board says the fade is on.
	const FADE_KEY = ${JSON.stringify(run_board_demo_keys.FADE_KEY)}
	// The text sizes, as a browser's zoom names them: percent of the usual font size, these and no
	// others. The font size is the exact share — xterm.js takes a fractional one as it is — so every
	// step is its own size; rounded to whole pixels, 75 and 80 would be one.
	const STEPS = [33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300]
	const USUAL = 100
	const USUAL_FONT_PX = 14
	const by_id = (id) => document.getElementById(id)
	const root = by_id('controls')
	const menu = by_id('board-menu')
	const more_button = by_id('more-button')
	const panel = by_id('theme-panel')
	// The themes scroll where the window is too short for them all; demo mode's entry, under them, is
	// outside what scrolls, so it is in sight whenever they are.
	const list = by_id('theme-list')
	const theme_item = by_id('theme-item')
	const sound_item = by_id('sound-item')
	const zoom_value = by_id('zoom-value')
	const full_item = by_id('fullscreen-item')
	const fps_item = by_id('fps-item')
	const demo_item = document.createElement('button')
	const shown = { theme: '', is_demo: false, effect: '', is_smooth: false, is_ceiling: false, fps: undefined, is_fade: false, sound: true, zoom: USUAL }
	let ports

	// A stored size that is no whole number within the bounds is the usual one.
	function zoom_of(kept) {
		return STEPS.includes(kept?.scale) ? kept.scale : USUAL
	}

	// The one place a percentage becomes the terminal's font size.
	function font_of(percent) {
		return (USUAL_FONT_PX * percent) / USUAL
	}

	function draw_sound() {
		const is_locked = shown.sound && ports !== undefined && ports.audio.is_locked()

		sound_item.setAttribute('aria-checked', String(shown.sound))
		sound_item.setAttribute('aria-label', shown.sound ? (is_locked ? 'Sound on — tap to let this browser play it' : 'Sound on') : 'Sound off')
		sound_item.classList.toggle('locked', is_locked)
	}

	function draw_theme() {
		for (const item of list.children) item.setAttribute('aria-checked', String(item.dataset.value === shown.theme))
		demo_item.setAttribute('aria-checked', String(shown.is_demo))
		theme_item.setAttribute('aria-label', 'Theme: ' + (THEMES.find((theme) => theme.value === shown.theme)?.label ?? shown.theme))
	}

	function draw_zoom() {
		zoom_value.textContent = String(shown.zoom) + '%'
		by_id('zoom-out').disabled = shown.zoom === STEPS[0]
		by_id('zoom-in').disabled = shown.zoom === STEPS.at(-1)
	}

	// The frame ceiling in force, as the board says it: the chosen stop, not what the display shows.
	function draw_fps() {
		fps_item.textContent = shown.fps === undefined ? 'FPS' : 'FPS ' + String(shown.fps)
	}

	function draw_full() {
		full_item.setAttribute('aria-checked', String(document.fullscreenElement !== null && document.fullscreenElement !== undefined))
	}

	// Demo mode's keys, shown while the board is in it: the play key it last played pressed, and the
	// smoothness switch pressed while the board says it is on, and the frame ceiling's while it says it is
	// switched, and the fade's while it says it is on, as its footer lights them.
	function is_pressed(key) {
		if (key === CEILING_KEY) return shown.is_ceiling
		if (key === FADE_KEY) return shown.is_fade
		return key === SMOOTH_KEY ? shown.is_smooth : key === shown.effect
	}

	function draw_demo() {
		for (const group of root.querySelectorAll('.demo-keys')) group.hidden = !shown.is_demo
		for (const key of root.querySelectorAll('.demo-keys button')) {
			key.setAttribute('aria-pressed', String(shown.is_demo && is_pressed(key.dataset.key)))
		}
	}

	function close_menu() {
		if (menu.hidden) return
		menu.hidden = true
		more_button.setAttribute('aria-expanded', 'false')
		ports?.focus()
	}

	function open_menu() {
		menu.hidden = false
		more_button.setAttribute('aria-expanded', 'true')
	}

	// Pinned open with the theme shown in sight, where the list scrolls.
	function open_themes() {
		panel.hidden = false
		for (const item of list.children) {
			if (item.dataset.value === shown.theme) item.scrollIntoView?.({ block: 'nearest' })
		}
	}

	function close_themes() {
		panel.hidden = true
		ports?.focus()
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

	// The menu's entries: each does its work and closes the menu.
	const PICKS = {
		'sound-item': tap_sound,
		'fullscreen-item': toggle_full,
		'theme-item': open_themes,
		'power-item': () => ports.send({ type: 'quit' }),
	}

	// The buttons that leave the menu as it is: the frame ceiling and the text size step within it.
	const TAPS = {
		'more-button': () => (menu.hidden ? open_menu() : close_menu()),
		'fps-item': () => ports.send({ type: 'ceiling' }),
		'theme-button': close_themes,
		'zoom-out': () => zoom_to(step(-1)),
		'zoom-in': () => zoom_to(step(1)),
		'zoom-value': () => zoom_to(USUAL),
	}

	function picked(button) {
		PICKS[button.id]()
		close_menu()
	}

	function tapped(event) {
		const button = event.target.closest('button')

		if (button === null || ports === undefined) return
		// A tap outside the open menu only closes it, a play key's or a theme's included.
		if (!menu.hidden && !menu.contains(button) && button !== more_button) close_menu()
		else if (PICKS[button.id] !== undefined) picked(button)
		else if (button === demo_item) ports.send({ type: 'demo' })
		else if (list.contains(button)) ports.send({ type: 'theme', value: button.dataset.value })
		else if (button.dataset.key !== undefined) ports.key(button.dataset.key)
		else TAPS[button.id]?.()
		// Worked from a keyboard, the button held the focus: the keys go back to the board.
		if (event.detail === 0 && menu.hidden) ports.focus()
	}

	function build_themes() {
		for (const theme of THEMES) {
			const item = document.createElement('button')

			item.type = 'button'
			item.setAttribute('role', 'menuitemradio')
			item.dataset.value = theme.value
			item.textContent = theme.label
			list.append(item)
		}

		// Demo mode is no theme: last in the list, under a rule, nearest the button it opened from.
		demo_item.type = 'button'
		demo_item.id = 'demo-item'
		demo_item.setAttribute('role', 'menuitemcheckbox')
		demo_item.textContent = 'demo'
		by_id('theme-menu').append(demo_item)
	}

	function listen() {
		// A tap or a click on a button leaves the focus where it was.
		root.addEventListener('pointerdown', (event) => event.preventDefault())
		root.addEventListener('mousedown', (event) => event.preventDefault())
		root.addEventListener('click', tapped)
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
	}

	function attach(given) {
		ports = given
		shown.zoom = given.zoom
		build_themes()
		full_item.hidden = document.fullscreenEnabled !== true
		listen()
		given.audio.on_change(draw_sound)
		draw_sound()
		draw_theme()
		draw_zoom()
		draw_full()
		draw_fps()
		draw_demo()
	}

	// What the board says the buttons show: the theme, demo mode, its last effect, the smoothness, the
	// frame ceiling switched and the one in force, the sound switch.
	function state(message) {
		if (typeof message.theme === 'string') shown.theme = message.theme
		if (typeof message.demo === 'boolean') shown.is_demo = message.demo
		if (typeof message.effect === 'string') shown.effect = message.effect
		if (typeof message.smooth === 'boolean') shown.is_smooth = message.smooth
		if (typeof message.ceiling === 'boolean') shown.is_ceiling = message.ceiling
		if (typeof message.fps === 'number') shown.fps = message.fps
		if (typeof message.fade === 'boolean') shown.is_fade = message.fade
		if (typeof message.sound === 'boolean') shown.sound = message.sound
		draw_theme()
		draw_sound()
		draw_fps()
		draw_demo()
	}

	return { attach, state, zoom_of, font_of }
})()
`

const run_board_serve_controls = {
	CONTROLS_HTML,
	CONTROLS_SCRIPT,
	CONTROLS_STYLE: run_board_serve_controls_style.CONTROLS_STYLE,
}

export { run_board_serve_controls }
