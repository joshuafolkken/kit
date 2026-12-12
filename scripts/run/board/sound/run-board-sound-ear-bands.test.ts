import { describe, expect, it } from 'vitest'
import { run_board_sound_ear_bands, type BandSummary } from './run-board-sound-ear-bands'
import { run_board_sound_ear_fft } from './run-board-sound-ear-fft'
import { run_board_sound_ear_fixture } from './run-board-sound-ear-fixture'

const { SAMPLE_RATE } = run_board_sound_ear_fft
const LENGTH = 24_000
const TONE_HZ = 1000
const LOUDER = 2

function sine(hz: number): Float64Array {
	return run_board_sound_ear_fixture.sine(hz, LENGTH)
}

function noise(): Float64Array {
	return run_board_sound_ear_fixture.noise(LENGTH)
}

function summary_at(summaries: Array<BandSummary>, hz: number): BandSummary | undefined {
	return summaries.find((summary) => summary.band[0] <= hz && hz < summary.band[1])
}

describe('run_board_sound_ear_bands.map_difference', () => {
	it('is 0 everywhere for the same signal', () => {
		const tone = sine(TONE_HZ)
		const difference = run_board_sound_ear_bands.map_difference(tone, tone)

		expect(difference.flat().every((value) => value === 0)).toBe(true)
	})

	it('shows a render 6 dB louder as audible in the tone band', () => {
		const tone = sine(TONE_HZ)
		const louder = tone.map((value) => value * LOUDER)
		const difference = run_board_sound_ear_bands.map_difference(tone, louder)
		const summary = summary_at(run_board_sound_ear_bands.band_summaries(difference), TONE_HZ)

		expect(summary?.worst.difference_db).toBeCloseTo(6.02, 1)
		expect(summary?.audible_ms).toBeGreaterThan(0)
	})
})

describe('run_board_sound_ear_bands.long_peaks', () => {
	it('finds the line of a sine first', () => {
		const [first] = run_board_sound_ear_bands.long_peaks(sine(TONE_HZ), 40)

		expect(first?.hz).toBeCloseTo(TONE_HZ, 0)
		expect(first?.below_top_db).toBe(0)
	})
})

describe('run_board_sound_ear_bands.top_band', () => {
	it('tops out where low-passed noise ends', () => {
		const low_passed = run_board_sound_ear_fft.band_passed(noise(), [0, 4000])
		const top = run_board_sound_ear_bands.top_band(low_passed, 20)

		expect(top.top_hz).toBe(4000)
		expect(top.levels_db).toHaveLength(SAMPLE_RATE / 2 / 1000)
	})
})
