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

	it('ignores a difference 20 dB or more under the clip in its band, above −60 dB re peak', () => {
		const loud = sine(TONE_HZ)
		const clip = Float64Array.from([...loud, ...loud.map((value) => value * 0.05)])
		const render = Float64Array.from([...loud, ...loud.map((value) => value * 0.02)])
		const difference = run_board_sound_ear_bands.map_difference(clip, render)
		const quiet = difference.slice(-10).map((row) => row.find((value) => value !== 0))

		expect(quiet).toEqual(Array.from({ length: 10 }))
	})

	it('measures a cell against silence from the floor, not from the silence', () => {
		const tone = sine(TONE_HZ)
		const silent = new Float64Array(LENGTH)
		const clip = Float64Array.from([...tone, ...silent])
		const render = Float64Array.from([...tone, ...tone])
		const difference = run_board_sound_ear_bands.map_difference(clip, render)
		const worst = Math.max(...difference.flat())

		expect(worst).toBeGreaterThan(0)
		expect(worst).toBeLessThanOrEqual(60)
	})
})

describe('run_board_sound_ear_bands.noise_bands', () => {
	it('marks noise bands and not the band of a held line', () => {
		const column = run_board_sound_ear_bands.BARK_BANDS.findIndex(
			(band) => band[0] <= TONE_HZ && TONE_HZ < band[1],
		)

		expect(run_board_sound_ear_bands.noise_bands(noise())[column]).toBe(true)
		expect(run_board_sound_ear_bands.noise_bands(sine(TONE_HZ))[column]).toBe(false)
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
