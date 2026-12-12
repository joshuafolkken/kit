import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_body } from './run-board-sound-flux-body'

// The flux sounds' measured bodies: noise shaped by its band levels and loudness knots, set to a peak.

const { at_peak, body, shaped } = run_board_sound_flux_body
const SPECTRUM = [[150, 500, 0] as const]
const KNOTS = [[0, 0] as const, [50, 1] as const, [100, 0] as const]

function peak_of(samples: Float64Array): number {
	return Math.max(...Array.from(samples, (value) => Math.abs(value)))
}

describe('run_board_sound_flux_body', () => {
	it('sets a sound to its peak', () => {
		const set = at_peak(Float64Array.from([0.1, -0.4, 0.2]), 0.8)

		expect(peak_of(set)).toBeCloseTo(0.8)
	})

	it('shapes samples by their loudness knots, silent where the knots are', () => {
		const flat = new Float64Array(4800).fill(1)
		const out = shaped(flat, KNOTS)

		expect(out[0]).toBe(0)
		expect(out[2400]).toBeCloseTo(1)
	})

	it('makes the same body from the same seed and another from another', () => {
		const one = body(SPECTRUM, KNOTS, 1)

		expect(body(SPECTRUM, KNOTS, 1)).toStrictEqual(one)
		expect(body(SPECTRUM, KNOTS, 2)).not.toStrictEqual(one)
		expect(peak_of(one)).toBeGreaterThan(0)
	})
})

describe('run_board_sound_flux_body edges', () => {
	const ORDER = 6
	const HALF = 0.5

	it('holds its bands once at a Butterworth order where given, in place of three first-order passes', () => {
		const steep = body(SPECTRUM, KNOTS, 1, { order: ORDER })

		expect(steep).not.toStrictEqual(body(SPECTRUM, KNOTS, 1))
		expect(peak_of(steep)).toBeGreaterThan(0)
	})

	it('moves its band edges by the glide’s ratio knots', () => {
		const glide = [[0, HALF] as const, [100, HALF] as const]
		const halved = [[75, 250, 0] as const]

		expect(body(SPECTRUM, KNOTS, 1, { order: ORDER, glide })).toStrictEqual(
			body(halved, KNOTS, 1, { order: ORDER }),
		)
	})
})
