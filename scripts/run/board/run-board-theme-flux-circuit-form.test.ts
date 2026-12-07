import { describe, expect, it } from 'vitest'
import { run_board_theme_flux_circuit_form } from './run-board-theme-flux-circuit-form'

// The time circuits' readout in the film's form: `MON DD YYYY ●AM HH:MM`, the lit lamp before its
// label, a twelve-hour clock; dashes and an unlit lamp where the clock cannot be read.

const { FULL_WIDTH, circuit_chars } = run_board_theme_flux_circuit_form

function text_of(text: string, has_year: boolean): string {
	return circuit_chars(text, has_year)
		.map(({ ch }) => ch)
		.join('')
}

describe('run_board_theme_flux_circuit_form', () => {
	it('reads a dated clock in the film’s order and form', () => {
		const film = text_of('1985-10-26 01:21', true)

		expect(film).toBe('OCT 26 1985 ●AM 01:21')
		expect(film).toHaveLength(FULL_WIDTH)
		expect(text_of('11-24 23:03', false)).toBe('NOV 24 ●PM 11:03')
	})

	it('reads midnight and noon as twelve', () => {
		expect(text_of('11-24 00:05', false)).toBe('NOV 24 ●AM 12:05')
		expect(text_of('11-24 12:05', false)).toBe('NOV 24 ●PM 12:05')
	})

	it('keeps the width in dashes, the lamp unlit, where it cannot read the clock', () => {
		const chars = circuit_chars('--:--', false)

		expect(chars.find(({ ch }) => ch === '●')?.role).toBe('off')
		expect(chars.map(({ ch }) => ch).join('')).toContain('--')
	})
})
