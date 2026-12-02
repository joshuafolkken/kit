import { describe, expect, it } from 'vitest'
import { run_board_demo_keys } from './run-board-demo-keys'
import type { KeyTaker } from './run-board-keys'
import { run_board_serve_controls } from './run-board-serve-controls'
import { run_board_serve_demo_keys } from './run-board-serve-demo-keys'
import { run_board_theme_keys, type KeyHolder } from './run-board-theme-keys'
import { run_board_theme_layer_fixture } from './run-board-theme-layer-fixture'

// joshuafolkken/kit#9182: demo mode's play keys as the served page's buttons, in keyboard rows beside
// the controls' column, named from the board's own key table; the key the board last played stands
// pressed, whether a tap or the keyboard typed it — a tap types its key into the page's terminal, the
// keyboard's path — and none once demo mode is left.

const { DEMO_ROWS, rows_beside } = run_board_serve_demo_keys
const NOW_MS = 20_000
const THEME_BUTTON_ID = 'id="theme-button"'

interface Told {
	is_demo: boolean
	effect: string | undefined
}

// The release the board calls as it gives the keys back: the test keeps typing to the last taker.
function keep_taker(): void {
	// the last taker stays, as the next intercept replaces it
}

// The board's keys in reach of demo mode, every chunk typed, and what the board told its buttons.
function demo_board(): { type: (chunk: string) => void; told: Array<Told> } {
	const told: Array<Told> = []
	const held: { taker: KeyTaker | undefined } = { taker: undefined }
	const holder: KeyHolder = {
		keys: {
			folded: undefined,
			intercept: (taker) => {
				held.taker = taker

				return keep_taker
			},
		},
	}
	const ports = {
		now: () => NOW_MS,
		sleep: async () => undefined,
		save: () => undefined,
		shown: (_value: string, is_demo: boolean, effect: string | undefined) => {
			told.push({ is_demo, effect })
		},
	}
	const claim = run_board_theme_keys.claim_of(
		run_board_theme_layer_fixture.ticking_run(0),
		holder,
		ports,
	)

	return { told, type: (chunk) => (held.taker === undefined ? claim(chunk) : held.taker(chunk)) }
}

describe('run_board_serve_demo_keys — the effect shown pressed', () => {
	it('follows the last play key typed, a tap and a key press alike', () => {
		const board = demo_board()

		board.type('/')
		board.type('w')
		board.type('d')
		// A work's key picks a work, not an effect: the effect pressed stays.
		board.type('3')

		expect(board.told.map((told) => told.effect)).toStrictEqual([undefined, 'w', 'd', 'd'])
	})

	it('clears once demo mode is left', () => {
		const board = demo_board()

		board.type('/')
		board.type('q')
		board.type('/')

		expect(board.told.at(-1)).toStrictEqual({ is_demo: false, effect: undefined })
	})

	it('draws the button the board says pressed, in the menu checked look', () => {
		const { CONTROLS_HTML, CONTROLS_SCRIPT, CONTROLS_STYLE } = run_board_serve_controls

		expect(CONTROLS_HTML).toContain('data-key="w" aria-label="W — NOTICE" aria-pressed="false"')
		expect(CONTROLS_SCRIPT).toContain('key.dataset.key === shown.effect')
		expect(CONTROLS_STYLE).toContain(
			'.demo-keys button[aria-pressed="true"] { background: rgba(255, 255, 255, .16); }',
		)
	})
})

describe('run_board_serve_demo_keys', () => {
	it('places the play keys in their keyboard rows, Q W E above A S D', () => {
		expect(DEMO_ROWS.map((row) => row.map((button) => button.key).join(''))).toStrictEqual([
			'qwe',
			'asd',
		])
	})

	it('names each button from the board table', () => {
		for (const button of DEMO_ROWS.flat()) {
			expect(button.name).toBe(run_board_demo_keys.effect_name(button.key))
		}
	})

	it('aligns the rows to the foot of the column, none beside its top button', () => {
		const [top, middle, bottom] = rows_beside(3)

		expect(top).toBe('')
		expect(middle).toContain('data-key="q"')
		expect(bottom).toContain('aria-label="D — ROW"')
	})

	it('puts the rows hidden into the page beside full screen and the theme button', () => {
		const html = run_board_serve_controls.CONTROLS_HTML

		expect(html).toMatch(/id="fullscreen-row"><div class="demo-keys"[^>]*hidden>/u)
		expect(html.indexOf('data-key="d"')).toBeLessThan(html.indexOf(THEME_BUTTON_ID))
	})

	it('puts none beside the power button under the theme button', () => {
		const html = run_board_serve_controls.CONTROLS_HTML
		const power_row = html.slice(html.indexOf(THEME_BUTTON_ID), html.indexOf('id="zoom"'))

		expect(power_row).toContain('id="power-button"')
		expect(power_row).not.toContain('demo-keys')
	})
})
