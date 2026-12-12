import { describe, expect, it } from 'vitest'
import { run_board_sound_ear_fixture } from './run-board-sound-ear-fixture'
import { run_board_sound_ear_lines } from './run-board-sound-ear-lines'

const { SAMPLE_RATE, sine, swept, noise } = run_board_sound_ear_fixture
const LENGTH = 24_000
const TONE_HZ = 1000
const START_HZ = 1000
const END_HZ = 2000
const VIBRATO_HZ = 5
const VIBRATO_SHARE = 0.01
const LENGTH_SECONDS = LENGTH / SAMPLE_RATE
const QUIET = 0.05

function chirp(seconds: number): number {
	return START_HZ + ((END_HZ - START_HZ) * seconds) / LENGTH_SECONDS
}

function vibrato(seconds: number): number {
	return TONE_HZ * (1 + VIBRATO_SHARE * Math.sin(2 * Math.PI * VIBRATO_HZ * seconds))
}

// The cents a ±`share` Hz swing spans either side of its centre, on average.
function cents_of(share: number): number {
	return (1200 * (Math.log2(1 + share) - Math.log2(1 - share))) / 2
}

describe('run_board_sound_ear_lines.track', () => {
	it('holds a sine at its Hz', () => {
		const points = run_board_sound_ear_lines.track(sine(TONE_HZ, LENGTH))

		expect(points.length).toBeGreaterThan(0)

		for (const point of points) expect(point.hz).toBeCloseTo(TONE_HZ, 0)
	})

	it('follows a linear chirp from its start to its end', () => {
		const sweep = run_board_sound_ear_lines.sweep(
			run_board_sound_ear_lines.track(swept(chirp, LENGTH)),
		)

		expect(sweep?.start_hz).toBeGreaterThan(START_HZ * 0.97)
		expect(sweep?.start_hz).toBeLessThan(START_HZ * 1.05)
		expect(sweep?.end_hz).toBeGreaterThan(END_HZ * 0.95)
		expect(sweep?.end_hz).toBeLessThan(END_HZ * 1.03)
	})

	it('measures a vibrato depth near its swing in cents', () => {
		const sweep = run_board_sound_ear_lines.sweep(
			run_board_sound_ear_lines.track(swept(vibrato, LENGTH)),
		)
		const expected = cents_of(VIBRATO_SHARE)

		expect(sweep?.fm_depth_cents).toBeGreaterThan(expected * 0.7)
		expect(sweep?.fm_depth_cents).toBeLessThan(expected * 1.3)
	})
})

describe('run_board_sound_ear_lines.sweep', () => {
	it('is undefined for an empty track', () => {
		expect(run_board_sound_ear_lines.sweep([])).toBeUndefined()
	})
})

describe('run_board_sound_ear_lines.prominence', () => {
	it('stands a sine over the noise it is mixed into', () => {
		const tone = sine(TONE_HZ, LENGTH)
		const mixed = noise(LENGTH, QUIET).map((value, index) => value + (tone[index] ?? 0))

		expect(run_board_sound_ear_lines.prominence(mixed, 250, TONE_HZ)).toBeGreaterThan(0)
	})
})
