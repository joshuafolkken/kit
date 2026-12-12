import { run_board_theme_defs } from '#scripts/run/board/theme/run-board-theme-defs'
import { describe, expect, it } from 'vitest'
import { run_board_serve_controls } from './run-board-serve-controls'
import { run_board_serve_demo_keys } from './run-board-serve-demo-keys'
import { run_board_serve_dom_fixture, type StubNode } from './run-board-serve-dom-fixture'

// joshuafolkken/kit#9182, joshuafolkken/kit#9371: the served page's buttons over the page's real
// markup — one `⋯` button whose menu names its entries in words and closes on a pick or a touch
// outside, the text size stepping within it; the themes pinned open by the theme entry, with demo
// mode's play keys, until the theme button puts them away.

const { CONTROLS_HTML, CONTROLS_SCRIPT } = run_board_serve_controls
const { by_id, run_over, tap } = run_board_serve_dom_fixture
const MORE_BUTTON = 'more-button'
const BOARD_MENU = 'board-menu'
const THEME_PANEL = 'theme-panel'
const THEME_LIST = 'theme-list'
const THEME_ITEM = 'theme-item'
const THEME_BUTTON = 'theme-button'
const SOUND_ITEM = 'sound-item'
const FULL_ITEM = 'fullscreen-item'
const POWER_ITEM = 'power-item'
const WOPR = 'wopr'
const KEYS = run_board_serve_demo_keys.DEMO_ROWS.flat().map((button) => button.key)

type Listener = (event: object) => void

interface Controls {
	attach: (ports: object) => void
	state: (message: object) => void
}

interface Page {
	root: StubNode
	controls: Controls
	keys: Array<string>
	sent: Array<unknown>
	sizes: Array<number>
	// The page's window, raising one of its events as the browser would.
	raise: (name: string, event: object) => void
}

function window_of(): { listen: (name: string, listener: Listener) => void; raise: Page['raise'] } {
	const heard = new Map<string, Array<Listener>>()

	return {
		listen: (name, listener) => heard.set(name, [...(heard.get(name) ?? []), listener]),
		raise: (name, event) => {
			const listeners = heard.get(name) ?? []

			for (const listener of listeners) listener(event)
		},
	}
}

function page_of(is_full = true): Page {
	const { listen, raise } = window_of()
	const page = { is_full, globals: { addEventListener: listen } }
	const { root, value } = run_over(CONTROLS_HTML, CONTROLS_SCRIPT, 'board_controls', page)
	const controls = value as Controls
	const told = { keys: new Array<string>(), sent: new Array<unknown>(), sizes: new Array<number>() }

	controls.attach({
		send: (message: unknown) => {
			told.sent.push(message)
		},
		key: (data: string) => {
			told.keys.push(data)
		},
		focus: () => undefined,
		set_zoom: (size: number) => {
			told.sizes.push(size)
		},
		zoom: 100,
		audio: { is_locked: () => false, unlock: () => undefined, on_change: () => undefined },
	})

	return { root, controls, raise, ...told }
}

function is_shown(node: StubNode | undefined): boolean {
	return node !== undefined && node.lineage().every((each) => !each.hidden)
}

function shown_buttons(root: StubNode): Array<string> {
	return root
		.all()
		.filter((node) => node.tag === 'button' && is_shown(node))
		.map((node) => node.id)
}

function key_button(root: StubNode, key: string): StubNode | undefined {
	return root.all().find((node) => node.dataset['key'] === key)
}

function pressed_keys(root: StubNode): Array<string> {
	return KEYS.filter((key) => key_button(root, key)?.getAttribute('aria-pressed') === 'true')
}

function theme_item(root: StubNode, label: string): StubNode | undefined {
	return by_id(root, THEME_LIST)?.children.find((item) => item.textContent === label)
}

function pinned(): Page {
	const page = page_of()

	tap(by_id(page.root, MORE_BUTTON))
	tap(by_id(page.root, THEME_ITEM))

	return page
}

describe('run_board_serve_controls — the one corner button', () => {
	it('shows only the ⋯ button until it is tapped', () => {
		const { root } = page_of()

		expect(shown_buttons(root)).toStrictEqual([MORE_BUTTON])
	})

	it('opens a menu whose entries are named in words', () => {
		const { root } = page_of()

		tap(by_id(root, MORE_BUTTON))

		expect(is_shown(by_id(root, BOARD_MENU))).toBe(true)
		expect(by_id(root, MORE_BUTTON)?.getAttribute('aria-expanded')).toBe('true')
		expect(
			[SOUND_ITEM, FULL_ITEM, THEME_ITEM, 'zoom-label', POWER_ITEM].map((id) =>
				by_id(root, id)?.textContent.replace(/^&#\d+;\s*/u, ''),
			),
		).toStrictEqual(['Sound', 'Full screen', 'Theme', 'Text size', 'Power'])
	})
})

describe('run_board_serve_controls — the menu entries', () => {
	it('sends the sound switch flip and closes the menu', () => {
		const { root, sent } = page_of()

		tap(by_id(root, MORE_BUTTON))
		tap(by_id(root, SOUND_ITEM))

		expect(sent).toEqual([{ type: 'flip' }])
		expect(by_id(root, BOARD_MENU)?.hidden).toBe(true)
	})

	it('sends quit from the power entry and closes the menu', () => {
		const { root, sent } = page_of()

		tap(by_id(root, MORE_BUTTON))
		tap(by_id(root, POWER_ITEM))

		expect(sent).toEqual([{ type: 'quit' }])
		expect(by_id(root, BOARD_MENU)?.hidden).toBe(true)
		expect(CONTROLS_HTML).toContain('<svg viewBox="0 0 24 24" aria-hidden="true"')
	})

	it('offers full screen only where the browser has it', () => {
		const { root } = page_of(false)

		expect(is_shown(by_id(root, FULL_ITEM))).toBe(false)
	})
})

const SMALLEST = 33
const USUAL_PERCENT = 100
const TAPS_DOWN = 20

// joshuafolkken/kit#9288: the text size goes down to 33%, 50% and 67%.
describe('run_board_serve_controls — the text size', () => {
	it('steps down from the usual size to 33% and stops there, the menu kept open', () => {
		const { root, sizes } = page_of()

		tap(by_id(root, MORE_BUTTON))
		for (let tapped = 0; tapped < TAPS_DOWN; tapped += 1) tap(by_id(root, 'zoom-out'))

		expect(sizes).toStrictEqual([90, 80, 75, 67, 50, SMALLEST])
		expect(by_id(root, 'zoom-out')?.disabled).toBe(true)
		expect(by_id(root, BOARD_MENU)?.hidden).toBe(false)
	})

	it('reads a kept 33 back and sizes the font as the exact share', () => {
		const { value } = run_over(CONTROLS_HTML, CONTROLS_SCRIPT, 'board_controls', { is_full: true })
		const sizing = value as { zoom_of: (kept: object) => number; font_of: (p: number) => number }

		expect(sizing.zoom_of({ scale: SMALLEST })).toBe(SMALLEST)
		expect(sizing.zoom_of({ scale: 34 })).toBe(USUAL_PERCENT)
		expect(sizing.font_of(SMALLEST)).toBeCloseTo(4.62, 2)
	})
})

describe('run_board_serve_controls — closing the menu from outside', () => {
	it('closes on a touch on the board outside the buttons', () => {
		const { root, raise } = page_of()

		tap(by_id(root, MORE_BUTTON))
		raise('pointerdown', { target: undefined })

		expect(by_id(root, BOARD_MENU)?.hidden).toBe(true)
	})

	it('closes on Esc and takes the key from the board', () => {
		const { root, raise } = page_of()
		const taken: Array<string> = []

		tap(by_id(root, MORE_BUTTON))
		raise('keydown', {
			key: 'Escape',
			preventDefault: () => {
				taken.push('default')
			},
			stopPropagation: () => {
				taken.push('propagation')
			},
		})

		expect(by_id(root, BOARD_MENU)?.hidden).toBe(true)
		expect(taken).toStrictEqual(['default', 'propagation'])
	})
})

// joshuafolkken/kit#45: the menu lists every theme in the order demo mode's keys follow, none first —
// past the last key too.
describe('run_board_serve_controls — the theme list order', () => {
	it('lists the themes in the shown order', () => {
		const { root } = pinned()
		const labels = by_id(root, THEME_LIST)?.children.map((item) => item.textContent)

		expect(labels).toStrictEqual(
			run_board_theme_defs.THEME_VALUES.map((value) => (value === '' ? 'none' : value)),
		)
	})
})

describe('run_board_serve_controls — the themes pinned open', () => {
	it('pins the theme list, the play keys and the theme button open from the theme entry', () => {
		const { root, controls } = pinned()

		controls.state({ demo: true })

		expect(by_id(root, BOARD_MENU)?.hidden).toBe(true)
		expect(is_shown(by_id(root, THEME_BUTTON))).toBe(true)
		expect(is_shown(theme_item(root, 'none'))).toBe(true)
		expect(KEYS.every((key) => is_shown(key_button(root, key)))).toBe(true)
	})
})

describe('run_board_serve_controls — the themes pinned open outside demo mode', () => {
	it('hides the play keys in the pinned themes outside demo mode', () => {
		const { root, controls } = pinned()

		controls.state({ demo: true })
		controls.state({ demo: false })

		expect(is_shown(by_id(root, THEME_BUTTON))).toBe(true)
		expect(KEYS.some((key) => is_shown(key_button(root, key)))).toBe(false)
	})
})

describe('run_board_serve_controls — picking in the pinned themes', () => {
	it('sends a picked theme and demo mode and stays open, a touch outside included', () => {
		const { root, sent, raise } = pinned()

		tap(theme_item(root, WOPR))
		tap(by_id(root, 'demo-item'))
		raise('pointerdown', { target: undefined })

		expect(sent).toEqual([{ type: 'theme', value: WOPR }, { type: 'demo' }])
		expect(by_id(root, THEME_PANEL)?.hidden).toBe(false)
	})

	it('puts the themes away on the theme button', () => {
		const { root } = pinned()

		tap(by_id(root, THEME_BUTTON))

		expect(shown_buttons(root)).toStrictEqual([MORE_BUTTON])
	})

	it('lists the board themes, none first, and marks the theme shown', () => {
		const { root, controls } = pinned()

		controls.state({ theme: WOPR })
		const items = by_id(root, THEME_LIST)?.children ?? []

		expect(items[0]?.textContent).toBe('none')
		expect(
			items
				.filter((item) => item.getAttribute('aria-checked') === 'true')
				.map((item) => item.textContent),
		).toStrictEqual([WOPR])
	})
})

describe('run_board_serve_controls — demo mode play keys', () => {
	it('types each tapped play key into the terminal and sends the board nothing', () => {
		const { root, controls, keys, sent } = pinned()

		controls.state({ demo: true })
		for (const key of KEYS) tap(key_button(root, key))

		expect(keys).toStrictEqual(KEYS)
		expect(sent).toStrictEqual([])
	})

	it('lets a play key tapped under the open menu only close it', () => {
		const { root, controls, keys } = pinned()

		controls.state({ demo: true })
		tap(by_id(root, MORE_BUTTON))
		tap(key_button(root, 'w'))

		expect(by_id(root, BOARD_MENU)?.hidden).toBe(true)
		expect(keys).toStrictEqual([])
	})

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
