import { describe, expect, it } from 'vitest'
import { run_board_demo_keys } from './run-board-demo-keys'
import { run_board_serve_controls } from './run-board-serve-controls'
import { run_board_serve_demo_keys } from './run-board-serve-demo-keys'

// joshuafolkken/kit#9182: demo mode's play keys as the served page's buttons, in keyboard rows beside
// the controls' column, named from the board's own key table.

const { DEMO_ROWS, rows_beside } = run_board_serve_demo_keys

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
		expect(html.indexOf('data-key="d"')).toBeLessThan(html.indexOf('id="theme-button"'))
	})
})
