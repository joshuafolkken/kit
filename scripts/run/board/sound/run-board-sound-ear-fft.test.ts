import { describe, expect, it } from 'vitest'
import { run_board_sound_ear_fft } from './run-board-sound-ear-fft'
import { run_board_sound_ear_fixture } from './run-board-sound-ear-fixture'

const { SAMPLE_RATE } = run_board_sound_ear_fft
const { sine } = run_board_sound_ear_fixture
const SIZE = 1024
const TONE_HZ = 3000
const LENGTH = 4800

function rms(values: Float64Array): number {
	return Math.sqrt(values.reduce((sum, value) => sum + value ** 2, 0) / values.length)
}

describe('run_board_sound_ear_fft.inverse', () => {
	it('gives back the input after a forward transform', () => {
		const input = Float64Array.from({ length: 8 }, (_, index) => index - 3)
		const spectrum = { re: Float64Array.from(input), im: new Float64Array(8) }

		run_board_sound_ear_fft.fft(spectrum)
		run_board_sound_ear_fft.inverse(spectrum)

		for (const [index, value] of input.entries()) expect(spectrum.re[index]).toBeCloseTo(value, 9)
	})
})

describe('run_board_sound_ear_fft.power_spectrum', () => {
	it('peaks at the bin of a sine', () => {
		const power = run_board_sound_ear_fft.power_spectrum(sine(TONE_HZ, LENGTH), 0, SIZE)
		const loudest = power.indexOf(Math.max(...power))

		expect(loudest).toBe(run_board_sound_ear_fft.bin_of(TONE_HZ, SIZE))
		expect(run_board_sound_ear_fft.hz_of(loudest, SIZE)).toBe(TONE_HZ)
	})
})

describe('run_board_sound_ear_fft helpers', () => {
	it('converts ms to samples at the board rate', () => {
		expect(run_board_sound_ear_fft.samples_of(10)).toBe(480)
	})

	it('reads a quantile of the values', () => {
		expect(run_board_sound_ear_fft.quantile([4, 1, 3, 2], 0.5)).toBe(3)
		expect(run_board_sound_ear_fft.quantile([], 0.5)).toBe(0)
	})

	it('reads dB of a power', () => {
		expect(run_board_sound_ear_fft.decibels(100)).toBeCloseTo(20, 6)
	})

	it('finds the vertex between bins', () => {
		expect(run_board_sound_ear_fft.vertex_offset([0, 1, 1], 1)).toBeCloseTo(0.5, 6)
		expect(run_board_sound_ear_fft.vertex_offset([0, 0, 0], 1)).toBe(0)
	})

	it('sums the power within a band', () => {
		const power = Float64Array.from({ length: SIZE / 2 }, () => 1)

		expect(run_board_sound_ear_fft.band_power(power, SIZE, [0, 4 * (SAMPLE_RATE / SIZE)])).toBe(4)
	})
})

describe('run_board_sound_ear_fft.band_passed', () => {
	it('keeps a sine within the band and removes one outside it', () => {
		const tone = sine(TONE_HZ, LENGTH)

		expect(rms(run_board_sound_ear_fft.band_passed(tone, [2000, 4000]))).toBeCloseTo(rms(tone), 1)
		expect(rms(run_board_sound_ear_fft.band_passed(tone, [5000, 8000]))).toBeLessThan(0.05)
	})
})
