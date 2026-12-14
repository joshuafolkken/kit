import { describe, expect, it } from 'vitest'
import { run_board_sound_formant, type Utterance } from './run-board-sound-formant'
import type { Samples } from './run-board-sound-shape'

// The source-filter voice: a glottal source through its formants and a noise source through its
// frication, lasting to the last level knot.

const { length_ms, spoken } = run_board_sound_formant
const RATE = 8000
const SAMPLES_PER_MS = RATE / 1000
const WORD: Utterance = {
	rate: RATE,
	pitch: [[0, 200]],
	voicing: [
		[0, 1],
		[50, 1],
	],
	effort: { close: 0.1, jitter: 0, shimmer: 0, breath: 0 },
	formants: [{ hz: [[0, 700]], width: 100, level: [[0, 1]] }],
	frication: [],
	seed: 7,
}
const HISS = {
	hz: [[0, 2000] as const],
	width: 1000,
	level: [[0, 1] as const, [80, 1] as const],
}

function energy(samples: Samples): number {
	return samples.reduce((sum, value) => sum + value * value, 0)
}

describe('run_board_sound_formant.length_ms', () => {
	it('lasts to the latest last knot of the voicing and the frication', () => {
		expect(length_ms(WORD)).toBe(50)
		expect(length_ms({ ...WORD, frication: [HISS] })).toBe(80)
	})
})

describe('run_board_sound_formant.spoken', () => {
	it('renders the word’s length at its rate, the same each time', () => {
		const samples = spoken(WORD)

		expect(samples).toHaveLength(50 * SAMPLES_PER_MS)
		expect(spoken(WORD)).toStrictEqual(samples)
	})

	it('sounds the voice through its formants, silent with the voicing off', () => {
		const silent = { ...WORD, voicing: WORD.voicing.map(([at]) => [at, 0] as const) }

		expect(energy(spoken(WORD))).toBeGreaterThan(0)
		expect(energy(spoken(silent))).toBe(0)
	})

	it('adds the noise branch through the frication', () => {
		const silent = { ...WORD, voicing: WORD.voicing.map(([at]) => [at, 0] as const) }

		expect(energy(spoken({ ...silent, frication: [HISS] }))).toBeGreaterThan(0)
	})
})
