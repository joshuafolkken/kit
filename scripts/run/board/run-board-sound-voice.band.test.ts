import { describe, expect, it } from 'vitest'
import { run_board_sound_filter, type Band } from './run-board-sound-filter'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// A noise segment held to a band, and a segment at a level of itself — the parts the skynet sounds
// add to a theme's voices as data. A noise left without a band stays white. Computed in memory.

const { at_level, band_hiss, beep, hiss, sound_samples } = run_board_sound_voice
const { noise } = run_board_sound_shape
const BAND: Band = { low_hz: 3000, high_hz: 11_000, peak: { hz: 7500, q: 1 } }

function alone(segment: Parameters<typeof at_level>[1]): Float64Array {
	return sound_samples({ peak: 1, layers: [[segment]] })
}

// Whether a segment renders the values given, by `===` so a -0 the summing makes matches a 0.
function renders(segment: Parameters<typeof at_level>[1], expected: Float64Array): boolean {
	const actual = alone(segment)

	return actual.length === expected.length && actual.every((value, at) => value === expected[at])
}

describe('run_board_sound_voice.band_hiss', () => {
	it('is the noise burst held to its band', () => {
		const held = run_board_sound_filter.banded(noise(40, 20, 9101), BAND)
		const segment = band_hiss(BAND, 40, 20, 9101)

		expect(renders(segment, held)).toBe(true)
	})

	it('leaves a noise burst without a band white, as it was', () => {
		const white = noise(40, 20, 9101)
		const no_band = { noise: { ms: 40, decay_ms: 20, seed: 9101, band: undefined } }
		const segment = hiss(40, 20, 9101)

		expect(renders(segment, white)).toBe(true)
		expect(renders(no_band, white)).toBe(true)
	})
})

describe('run_board_sound_voice.at_level', () => {
	it('scales a segment to its level, so a sound’s parts keep their measured balance', () => {
		const full = alone(beep(1878, 20, 'sine'))
		const segment = at_level(0.045, beep(1878, 20, 'sine'))

		expect(
			renders(
				segment,
				full.map((value) => value * 0.045),
			),
		).toBe(true)
	})

	it('leaves a segment at level 1 as it is', () => {
		const plain = alone(beep(718, 20, 'sine'))
		const segment = at_level(1, beep(718, 20, 'sine'))

		expect(renders(segment, plain)).toBe(true)
	})
})
