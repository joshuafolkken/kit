import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_crackle } from './run-board-sound-flux-crackle'
import { run_board_sound_flux_switch_on } from './run-board-sound-flux-switch-on'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// The interior's spark sound under a ROW's diode beep: a seeded hiss, its lower half pulsed at the
// mains' rate, its levels repeating along the effect's phrase, faded in and out.

const { MAINS_HZ, PHRASE_MS, crackle_cues, crackle_samples } = run_board_sound_flux_crackle
const { SWITCH_ON_MS } = run_board_sound_flux_switch_on
const { SAMPLE_RATE } = run_board_sound_shape
const { sample_at } = run_board_sound_voice
const SHORT_MS = 600
// The envelope read in windows short against the phrase's steps, long against the mains' period.
const WINDOW_MS = 50
const FULL_TURN = Math.PI + Math.PI
// The mains' line against the rates beside it, in the squared signal's spectrum.
const NEIGHBOR_HZ = [47, 53, 67, 73]
const LINE_OVER_NEIGHBORS = 3
// A faded end against the sound's loudest.
const NEAR_ZERO = 0.01
const BEEP_MS = 500

function loudest(samples: Samples): number {
	return Math.max(...Array.from(samples, (value) => Math.abs(value)))
}

// Window rms in dB along `samples`.
function envelope_database(samples: Samples): Array<number> {
	const size = sample_at(WINDOW_MS)
	const count = Math.floor(samples.length / size)

	return Array.from({ length: count }, (_, window) => {
		const part = samples.subarray(window * size, (window + 1) * size)
		const power = part.reduce((sum, value) => sum + value * value, 0) / size

		return 10 * Math.log10(power)
	})
}

function mean_of(values: ReadonlyArray<number>, count: number): number {
	return values.slice(0, count).reduce((sum, value) => sum + value, 0) / count
}

function correlation(left: ReadonlyArray<number>, right: ReadonlyArray<number>): number {
	const count = Math.min(left.length, right.length)
	const [left_mean, right_mean] = [mean_of(left, count), mean_of(right, count)]
	let [both, left_sum, right_sum] = [0, 0, 0]

	for (let index = 0; index < count; index += 1) {
		const [a_value, b_value] = [(left[index] ?? 0) - left_mean, (right[index] ?? 0) - right_mean]

		both += a_value * b_value
		left_sum += a_value * a_value
		right_sum += b_value * b_value
	}

	return both / Math.sqrt(left_sum * right_sum)
}

// The magnitude of `hz` in `samples` (one DFT bin).
function magnitude(samples: Samples, hz: number): number {
	let [real, imaginary] = [0, 0]

	for (const [index, value] of samples.entries()) {
		const angle = (FULL_TURN * hz * index) / SAMPLE_RATE

		real += value * Math.cos(angle)
		imaginary += value * Math.sin(angle)
	}

	return Math.hypot(real, imaginary)
}

describe('run_board_sound_flux_crackle.crackle_samples', () => {
	it('renders the same samples for a length every time, as long as it', () => {
		const once = crackle_samples(SHORT_MS)

		expect(crackle_samples(SHORT_MS)).toStrictEqual(once)
		expect(once).toHaveLength(sample_at(SHORT_MS))
	})

	it('fades in from and out to near zero', () => {
		const samples = crackle_samples(SHORT_MS)
		const top = loudest(samples)

		expect(Math.abs(samples[0] ?? 1)).toBeLessThan(top * NEAR_ZERO)
		expect(Math.abs(samples.at(-1) ?? 1)).toBeLessThan(top * NEAR_ZERO)
	})

	it('repeats its envelope every phrase, unlike at half a phrase', () => {
		const envelope = envelope_database(crackle_samples(PHRASE_MS * 3))
		const phrase = PHRASE_MS / WINDOW_MS
		const inner = envelope.slice(2, 2 + phrase)
		const repeated = correlation(inner, envelope.slice(2 + phrase))
		const shifted = correlation(inner, envelope.slice(2 + phrase / 2))

		expect(repeated).toBeGreaterThan(shifted)
		expect(repeated).toBeGreaterThan(0.5)
	})

	it('carries a line at the mains’ rate in its envelope', () => {
		const samples = crackle_samples(PHRASE_MS)
		const inner = samples.subarray(sample_at(100), sample_at(PHRASE_MS - 100))
		const squared = inner.map((value) => value * value)
		const line = magnitude(squared, MAINS_HZ)
		const beside = Math.max(...NEIGHBOR_HZ.map((hz) => magnitude(squared, hz)))

		expect(line).toBeGreaterThan(beside * LINE_OVER_NEIGHBORS)
	})
})

describe('run_board_sound_flux_crackle.crackle_cues', () => {
	it('lays none on a row shorter than a beep past the switch-on', () => {
		expect(crackle_cues(0.03, SWITCH_ON_MS + BEEP_MS - 1, BEEP_MS)).toStrictEqual([])
	})

	it('starts at the switch-on’s end and ends with the typing, at the peak it is given', () => {
		const typing_ms = SWITCH_ON_MS + 1000
		const [cue] = crackle_cues(0.03, typing_ms, BEEP_MS)
		const samples =
			cue === undefined ? new Float64Array() : run_board_sound_voice.sound_samples(cue.sound)

		expect(cue?.at_ms).toBe(SWITCH_ON_MS)
		expect(cue?.sound.peak).toBe(0.03)
		expect(samples).toHaveLength(sample_at(typing_ms - SWITCH_ON_MS))
	})
})
