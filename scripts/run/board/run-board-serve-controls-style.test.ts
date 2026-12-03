import { describe, expect, it } from 'vitest'
import { run_board_serve_controls_style } from './run-board-serve-controls-style'

// joshuafolkken/kit#9371: the look of the served board's buttons — never dimmed while nobody is at
// them, the menu's checked entries marked, every button a 44 px target.

const { CONTROLS_STYLE } = run_board_serve_controls_style

describe('run_board_serve_controls_style', () => {
	it('does not dim the buttons while nobody is at them', () => {
		expect(CONTROLS_STYLE).not.toMatch(/#controls \{[^}]*opacity/u)
		expect(CONTROLS_STYLE).not.toContain('awake')
	})

	it('marks a checked menu entry with a tick', () => {
		expect(CONTROLS_STYLE).toContain('#board-menu button[aria-checked="true"]::before')
		expect(CONTROLS_STYLE).toContain("content: '✓'")
	})

	it('makes every button a 44 px target', () => {
		expect(CONTROLS_STYLE).toMatch(/#controls button \{[^}]*min-width: 44px; height: 44px;/u)
	})

	it('sizes the power glyph to the menu text beside its word', () => {
		expect(CONTROLS_STYLE).toContain(
			'#power-item svg { display: inline-block; width: 18px; height: 18px; margin-right: 4px; vertical-align: -3px; }',
		)
	})
})
