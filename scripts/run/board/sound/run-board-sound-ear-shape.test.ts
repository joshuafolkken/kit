import { describe, expect, it } from 'vitest'
import { run_board_sound_ear_fixture } from './run-board-sound-ear-fixture'
import { run_board_sound_ear_frames } from './run-board-sound-ear-frames'
import { run_board_sound_ear_shape } from './run-board-sound-ear-shape'

const { SAMPLE_RATE, sine, noise } = run_board_sound_ear_fixture
const LENGTH = 24_000
const TAIL_LENGTH = 72_000
const TONE_HZ = 1000
const RAMP_MS = 50
const DECAY_MS = 100
const NOTE_MS = 200

function samples_of(ms: number): number {
	return (ms * SAMPLE_RATE) / 1000
}

// A sine whose level ramps linearly from 0 to full over `RAMP_MS`, then holds.
function ramped(): Float64Array {
	const ramp = samples_of(RAMP_MS)

	return sine(TONE_HZ, LENGTH).map((value, index) => value * Math.min(1, index / ramp))
}

// A sine held for `NOTE_MS`, then decaying by e every `DECAY_MS`, long enough for every tail point.
function decaying(): Float64Array {
	const note = samples_of(NOTE_MS)
	const decay = samples_of(DECAY_MS)

	return sine(TONE_HZ, TAIL_LENGTH).map(
		(value, index) => value * (index < note ? 1 : Math.exp(-(index - note) / decay)),
	)
}

describe('run_board_sound_ear_shape.attack', () => {
	it('rises over 80 % of a linear ramp', () => {
		const attack = run_board_sound_ear_shape.attack(run_board_sound_ear_frames.envelope(ramped()))

		expect(attack.rise_ms).toBeGreaterThanOrEqual(RAMP_MS * 0.8 - 2)
		expect(attack.rise_ms).toBeLessThanOrEqual(RAMP_MS * 0.8 + 2)
	})
})

describe('run_board_sound_ear_shape.tail', () => {
	it('falls about 8.7 dB per decay constant after the note ends', () => {
		const tail = run_board_sound_ear_shape.tail(run_board_sound_ear_frames.envelope(decaying()))
		const [first, second] = tail

		expect(tail).toHaveLength(4)
		expect((first?.level_db ?? 0) - (second?.level_db ?? 0)).toBeCloseTo(
			(20 * Math.log10(Math.E) * (DECAY_MS / 2)) / DECAY_MS,
			0,
		)
	})

	it('reads no point past the end of a WAV cut at the sound', () => {
		const tail = run_board_sound_ear_shape.tail(
			run_board_sound_ear_frames.envelope(sine(TONE_HZ, LENGTH)),
		)

		expect(tail).toEqual([])
	})
})

describe('run_board_sound_ear_shape.shape', () => {
	it('is all lines for a sine and lasts its length', () => {
		const shape = run_board_sound_ear_shape.shape(sine(TONE_HZ, LENGTH))

		expect(shape.tonal_share).toBeGreaterThan(0.9)
		expect(shape.length_ms).toBe((LENGTH * 1000) / SAMPLE_RATE)
	})

	it('is mostly not lines for noise', () => {
		expect(run_board_sound_ear_shape.shape(noise(LENGTH)).tonal_share).toBeLessThan(0.2)
	})

	it('measures nothing for silence', () => {
		const shape = run_board_sound_ear_shape.shape(new Float64Array(LENGTH))

		expect(shape.length_ms).toBe(0)
		expect(shape.tonal_share).toBe(0)
	})
})
