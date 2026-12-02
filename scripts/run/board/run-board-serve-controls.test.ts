import { describe, expect, it } from 'vitest'
import { run_board_serve_controls } from './run-board-serve-controls'
import { run_board_serve_demo_keys } from './run-board-serve-demo-keys'
import { run_board_serve_dom_fixture, type StubNode } from './run-board-serve-dom-fixture'

// joshuafolkken/kit#9182: the served page's buttons over the page's real markup — demo mode's play keys
// hidden outside it, each tap typing its own key; the open menu takes its own taps and a play key
// tapped under it only closes it; the play key the board last played stands pressed.

const { CONTROLS_HTML, CONTROLS_SCRIPT } = run_board_serve_controls
const { by_id, run_over, tap } = run_board_serve_dom_fixture
const THEME_BUTTON = 'theme-button'
const THEME_LIST = 'theme-list'
const POWER_BUTTON = 'power-button'
const KEYS = run_board_serve_demo_keys.DEMO_ROWS.flat().map((button) => button.key)

interface Controls {
	attach: (ports: object) => void
	state: (message: object) => void
}

interface Page {
	root: StubNode
	controls: Controls
	keys: Array<string>
	sent: Array<unknown>
}

function page_of(is_full = true): Page {
	const { root, value } = run_over(CONTROLS_HTML, CONTROLS_SCRIPT, 'board_controls', { is_full })
	const controls = value as Controls
	const keys: Array<string> = []
	const sent: Array<unknown> = []

	controls.attach({
		send: (message: unknown) => {
			sent.push(message)
		},
		key: (data: string) => {
			keys.push(data)
		},
		focus: () => undefined,
		set_zoom: () => undefined,
		zoom: 100,
		audio: { is_locked: () => false, unlock: () => undefined, on_change: () => undefined },
	})

	return { root, controls, keys, sent }
}

function key_button(root: StubNode, key: string): StubNode | undefined {
	return root.all().find((node) => node.dataset['key'] === key)
}

function shown_groups(root: StubNode): number {
	return root.querySelectorAll('.demo-keys').filter((group) => !group.hidden).length
}

function pressed_keys(root: StubNode): Array<string> {
	return KEYS.filter((key) => key_button(root, key)?.getAttribute('aria-pressed') === 'true')
}

describe('run_board_serve_controls — demo mode play keys', () => {
	it('hides the play keys outside demo mode and shows them in it', () => {
		const { root, controls } = page_of()

		expect(shown_groups(root)).toBe(0)
		controls.state({ demo: true })
		expect(shown_groups(root)).toBe(run_board_serve_demo_keys.DEMO_ROWS.length)
		controls.state({ demo: false })
		expect(shown_groups(root)).toBe(0)
	})

	it('types each tapped play key into the terminal and sends the board nothing', () => {
		const { root, controls, keys, sent } = page_of(false)

		controls.state({ demo: true })
		for (const key of KEYS) tap(key_button(root, key))

		expect(keys).toStrictEqual(KEYS)
		expect(sent).toStrictEqual([])
	})

	it('lets the open menu take its entries and a play key under it only close it', () => {
		const { root, controls, keys, sent } = page_of()

		controls.state({ demo: true })
		tap(by_id(root, THEME_BUTTON))
		tap(key_button(root, 'w'))

		expect(by_id(root, 'theme-menu')?.hidden).toBe(true)
		expect(keys).toStrictEqual([])
		tap(by_id(root, THEME_BUTTON))
		tap(by_id(root, 'demo-item'))
		// The page's own objects, made in the script's realm: equal by value, not by prototype.
		expect(sent).toEqual([{ type: 'demo' }])
	})
})

describe('run_board_serve_controls — the play key pressed', () => {
	it('stands the play key the board last played pressed, none out of demo mode', () => {
		const { root, controls } = page_of()

		controls.state({ demo: true, effect: 'w' })
		expect(pressed_keys(root)).toStrictEqual(['w'])
		controls.state({ effect: 'd' })
		expect(pressed_keys(root)).toStrictEqual(['d'])
		controls.state({ demo: false, effect: '' })
		expect(pressed_keys(root)).toStrictEqual([])
	})
})

interface Sizing {
	zoom_of: (kept: object) => number
	font_of: (percent: number) => number
}

const SMALLEST = 33
const USUAL_PERCENT = 100
const TAPS_DOWN = 20

// joshuafolkken/kit#9288: the text size goes down to 33%, 50% and 67%.
describe('run_board_serve_controls — the text size', () => {
	it('steps down from the usual size to 33% and stops there', () => {
		const { root, value } = run_over(CONTROLS_HTML, CONTROLS_SCRIPT, 'board_controls', {
			is_full: true,
		})
		const sizes: Array<number> = []

		;(value as Controls).attach({
			send: () => undefined,
			key: () => undefined,
			focus: () => undefined,
			set_zoom: (size: number) => {
				sizes.push(size)
			},
			zoom: USUAL_PERCENT,
			audio: { is_locked: () => false, unlock: () => undefined, on_change: () => undefined },
		})
		for (let tapped = 0; tapped < TAPS_DOWN; tapped += 1) tap(by_id(root, 'zoom-out'))

		expect(sizes).toStrictEqual([90, 80, 75, 67, 50, SMALLEST])
		expect(by_id(root, 'zoom-out')?.disabled).toBe(true)
	})

	it('reads a kept 33 back and sizes the font as the exact share', () => {
		const { value } = run_over(CONTROLS_HTML, CONTROLS_SCRIPT, 'board_controls', { is_full: true })
		const sizing = value as unknown as Sizing

		expect(sizing.zoom_of({ scale: SMALLEST })).toBe(SMALLEST)
		expect(sizing.zoom_of({ scale: 34 })).toBe(USUAL_PERCENT)
		expect(sizing.font_of(SMALLEST)).toBeCloseTo(4.62, 2)
	})
})

describe('run_board_serve_controls — the theme menu', () => {
	it('lists the board themes, none first, and marks the theme shown', () => {
		const { root, controls } = page_of()

		controls.state({ theme: 'wopr' })
		const items = by_id(root, THEME_LIST)?.children ?? []

		expect(items[0]?.textContent).toBe('none')
		expect(
			items
				.filter((item) => item.getAttribute('aria-checked') === 'true')
				.map((item) => item.textContent),
		).toStrictEqual(['wopr'])
	})

	it('sends the theme an entry picks', () => {
		const { root, sent } = page_of()
		const wopr = by_id(root, THEME_LIST)?.children.find((item) => item.textContent === 'wopr')

		tap(by_id(root, THEME_BUTTON))
		tap(wopr)

		expect(sent).toEqual([{ type: 'theme', value: 'wopr' }])
	})
})

// The power button at the column's foot: its tap is the board's quit switch, as Ctrl-C is.
describe('run_board_serve_controls — the power button', () => {
	it('stands the column sound, full screen, theme, power from the top', () => {
		const { root } = page_of()
		const column = by_id(root, 'controls-column')?.children ?? []
		const ids = column.map((row) => row.children.find((node) => node.tag === 'button')?.id)

		expect(ids).toStrictEqual(['sound-button', 'fullscreen-button', THEME_BUTTON, POWER_BUTTON])
	})

	// One button (44px) and one gap (8px) higher than with the theme at the foot, so the menu's foot
	// stays level with the theme button's.
	it('opens the theme menu with its foot level with the theme button', () => {
		const { CONTROLS_STYLE } = run_board_serve_controls

		expect(CONTROLS_STYLE).toContain('right: 52px; bottom: 104px;')
		expect(CONTROLS_STYLE).toContain('max-height: calc(100dvh - 136px')
	})

	it('sends quit on a tap, its glyph hidden from assistive technology', () => {
		const { root, sent } = page_of()
		const power = by_id(root, POWER_BUTTON)

		tap(power)

		expect(sent).toEqual([{ type: 'quit' }])
		expect(power?.getAttribute('aria-label')).toBe('Power')
		expect(CONTROLS_HTML).toContain('<svg viewBox="0 0 24 24" aria-hidden="true"')
	})

	it('sizes the power glyph to the other buttons’ glyphs, centred', () => {
		expect(run_board_serve_controls.CONTROLS_STYLE).toContain(
			'#power-button svg { display: block; width: 18px; height: 18px; margin: 0 auto; }',
		)
	})
})
