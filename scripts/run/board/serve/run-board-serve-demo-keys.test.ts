import { run_board_demo_keys } from '#scripts/run/board/run-board-demo-keys'
import type { KeyTaker } from '#scripts/run/board/run-board-keys'
import { run_board_theme_keys, type KeyHolder } from '#scripts/run/board/theme/run-board-theme-keys'
import { run_board_theme_layer_fixture } from '#scripts/run/board/theme/run-board-theme-layer-fixture'
import { describe, expect, it } from 'vitest'
import { run_board_serve_controls } from './run-board-serve-controls'
import { run_board_serve_demo_keys } from './run-board-serve-demo-keys'

// joshuafolkken/kit#9182: demo mode's play keys as the served page's buttons, in keyboard rows beside
// the theme button in the theme panel, named from the board's own key table; the key the board last played stands
// pressed, whether a tap or the keyboard typed it — a tap types its key into the page's terminal, the
// keyboard's path — and none once demo mode is left.

const { DEMO_ROWS, rows_html } = run_board_serve_demo_keys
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
		expect(CONTROLS_SCRIPT).toContain('key === shown.effect')
		expect(CONTROLS_SCRIPT).toContain('key === SMOOTH_KEY ? shown.is_smooth')
		expect(CONTROLS_SCRIPT).toContain('if (key === CEILING_KEY) return shown.is_ceiling')
		expect(CONTROLS_STYLE).toContain(
			'.demo-keys button[aria-pressed="true"] { background: rgba(255, 255, 255, .16); }',
		)
	})
})

describe('run_board_serve_demo_keys', () => {
	it('places the keys in their keyboard rows, Q W E above A S D F, C under them', () => {
		expect(DEMO_ROWS.map((row) => row.map((button) => button.key).join(''))).toStrictEqual([
			'qwe',
			'asdf',
			'c',
		])
	})

	it('names each button from the board table, a switch by what it switches', () => {
		for (const button of DEMO_ROWS.flat()) {
			expect(button.name).toBe(run_board_demo_keys.key_name(button.key))
		}

		expect(DEMO_ROWS.flat().map((button) => button.name)).toContain('SMOOTH')
		expect(DEMO_ROWS.flat().map((button) => button.name)).toContain('FPS')
	})

	it('stacks Q W E above A S D, each row hidden', () => {
		const html = rows_html()

		expect(html.startsWith('<div class="demo-keys"')).toBe(true)
		expect(html.indexOf('data-key="e"')).toBeLessThan(html.indexOf('data-key="a"'))
		expect(html.match(/<div class="demo-keys"[^>]*hidden>/gu)).toHaveLength(DEMO_ROWS.length)
	})

	it('names the frame ceiling in force on the menu’s FPS entry, which asks the board to step it', () => {
		const { CONTROLS_HTML, CONTROLS_SCRIPT } = run_board_serve_controls

		expect(CONTROLS_HTML).toContain('<button id="fps-item" type="button" role="menuitem"></button>')
		expect(CONTROLS_SCRIPT).toContain("'FPS ' + String(shown.fps)")
		expect(CONTROLS_SCRIPT).toContain("'fps-item': () => ports.send({ type: 'ceiling' })")
	})

	it('puts the rows beside the theme button in the theme panel, none in the menu', () => {
		const html = run_board_serve_controls.CONTROLS_HTML
		const keys_at = html.indexOf('data-key="q"')

		expect(html).toContain(`${rows_html()}<button ${THEME_BUTTON_ID}`)
		expect(keys_at).toBeGreaterThan(html.indexOf('id="theme-panel"'))
		expect(html.slice(html.indexOf('id="board-menu"'))).not.toContain('demo-keys')
	})
})
