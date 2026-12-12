import { describe, expect, it } from 'vitest'
import { run_board_sound_ear_fixture } from './run-board-sound-ear-fixture'
import { run_board_sound_ear_frames } from './run-board-sound-ear-frames'

const { SAMPLE_RATE, sine, noise } = run_board_sound_ear_fixture
const LENGTH = 24_000
const CARRIER_HZ = 1000
const AM_HZ = 20
const AM_DEPTH = 0.5
const PULSE_MS = 10
const PULSE_WIDTH = 24
const CLICK_EVERY = 2400
const CLICK_LEVEL = 0.9

// A carrier whose level swings by `AM_DEPTH` at `AM_HZ`.
function modulated(): Float64Array {
	return sine(CARRIER_HZ, LENGTH).map(
		(value, index) =>
			value * (1 + AM_DEPTH * Math.sin((2 * Math.PI * AM_HZ * index) / SAMPLE_RATE)),
	)
}

// Short bursts every `PULSE_MS`, silence between.
function pulses(): Float64Array {
	const period = (PULSE_MS * SAMPLE_RATE) / 1000

	return Float64Array.from({ length: LENGTH }, (_, index) => (index % period < PULSE_WIDTH ? 1 : 0))
}

// Quiet noise with a loud click every `CLICK_EVERY` samples.
function clicks(): Float64Array {
	return noise(LENGTH, 0.01).map((value, index) =>
		index % CLICK_EVERY === 0 ? CLICK_LEVEL : value,
	)
}

describe('run_board_sound_ear_frames.am_depth', () => {
	it('reads the depth of an amplitude-modulated carrier', () => {
		const levels = run_board_sound_ear_frames.envelope(modulated())

		expect(run_board_sound_ear_frames.am_depth(levels)).toBeCloseTo(AM_DEPTH, 1)
	})

	it('is 0 for silence', () => {
		expect(run_board_sound_ear_frames.am_depth([0, 0, 0])).toBe(0)
	})
})

describe('run_board_sound_ear_frames.pulse', () => {
	it('finds the period of a pulse train', () => {
		const pulse = run_board_sound_ear_frames.pulse(pulses())

		expect(pulse.period_ms).toBe(PULSE_MS)
		expect(pulse.strength).toBeGreaterThan(0.9)
	})
})

describe('run_board_sound_ear_frames.kurtosis', () => {
	it('is 1.8 for uniform noise', () => {
		expect(run_board_sound_ear_frames.kurtosis(noise(LENGTH))).toBeCloseTo(1.8, 1)
	})

	it('is 1.5 for a sine', () => {
		expect(run_board_sound_ear_frames.kurtosis(sine(CARRIER_HZ, LENGTH))).toBeCloseTo(1.5, 2)
	})

	it('is high for clicks over quiet noise', () => {
		expect(run_board_sound_ear_frames.kurtosis(clicks())).toBeGreaterThan(10)
	})
})

describe('run_board_sound_ear_frames.frames', () => {
	it('counts the crackles of clicks', () => {
		const frames = run_board_sound_ear_frames.frames(clicks())

		expect(frames.crackle_per_second).toBeGreaterThan(0)
		expect(frames.kurtosis.length).toBeGreaterThan(0)
	})

	it('counts no crackles in a steady sine', () => {
		expect(run_board_sound_ear_frames.frames(sine(CARRIER_HZ, LENGTH)).crackle_per_second).toBe(0)
	})
})
