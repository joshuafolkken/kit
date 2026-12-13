import { describe, expect, it } from 'vitest'
import { run_board_sound_filter, type Band } from './run-board-sound-filter'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'

// A noise burst held to a band (the skynet theme's bursts): first-order edges, a resonant peak where
// given and a comb where given. Computed in memory; nothing is written or played.

const { banded } = run_board_sound_filter
const { SAMPLE_RATE, noise, silence, tone } = run_board_sound_shape
const BAND: Band = { low_hz: 3000, high_hz: 8000 }
const MS = 200

function rms(samples: Samples): number {
	const sum = samples.reduce((total, value) => total + value * value, 0)

	return Math.sqrt(sum / samples.length)
}

function passed(hz: number, band: Band): number {
	return (
		rms(banded(tone({ hz, ms: MS, wave: 'sine' }), band)) / rms(tone({ hz, ms: MS, wave: 'sine' }))
	)
}

function impulse(): Samples {
	const out = silence(MS)

	out[0] = 1

	return out
}

describe('run_board_sound_filter.banded', () => {
	it('returns a new array as long as its input, leaving the input as it was', () => {
		const white = noise(MS, MS, 7)
		const copy = Float64Array.from(white)
		const held = banded(white, BAND)

		expect(held).not.toBe(white)
		expect(held).toHaveLength(white.length)
		expect(white).toStrictEqual(copy)
	})

	it('passes a tone inside the band and holds back ones below and above it', () => {
		const inside = passed(5000, BAND)

		expect(inside).toBeGreaterThan(0.5)
		expect(passed(200, BAND)).toBeLessThan(inside / 5)
		// First-order edges: a gentle fall above the band.
		expect(passed(20_000, BAND)).toBeLessThan(inside / 1.5)
	})
})

describe('run_board_sound_filter.banded — its peak and its comb', () => {
	it('peaks at its centre and falls away on both sides with a peak given', () => {
		const peaked: Band = { low_hz: 1500, high_hz: 9000, peak: { hz: 5500, q: 2 } }
		const centre = passed(5500, peaked)

		expect(passed(2000, peaked)).toBeLessThan(centre / 2)
		expect(passed(8000, peaked)).toBeLessThan(centre)
	})

	it('adds the band’s output to itself one comb period later with a comb given', () => {
		const comb_hz = 717
		const delay = Math.round(SAMPLE_RATE / comb_hz)
		const plain = banded(impulse(), BAND)
		const combed = banded(impulse(), { ...BAND, comb_hz })

		expect(combed.slice(0, delay)).toStrictEqual(plain.slice(0, delay))
		expect(combed[delay]).toBe((plain[delay] ?? 0) + (plain[0] ?? 0))
	})

	it('falls away far more steeply past the band at a Butterworth order, the band itself passed', () => {
		const steep: Band = { ...BAND, order: 6 }

		expect(passed(5000, steep)).toBeGreaterThan(0.8)
		expect(passed(16_000, steep)).toBeLessThan(passed(16_000, BAND) / 10)
	})

	it('moves its edges by the glide ms by ms, its last ratio held past its end', () => {
		const white = noise(MS, MS, 5)
		const halved: Band = { low_hz: BAND.low_hz / 2, high_hz: BAND.high_hz / 2, order: 6 }
		const halves = Array.from({ length: MS + 1 }, () => 0.5)

		expect(banded(white, { ...BAND, order: 6, glide: halves })).toStrictEqual(banded(white, halved))
		expect(banded(white, { ...BAND, order: 6, glide: [0.5] })).toStrictEqual(banded(white, halved))
	})

	it('leaves a band with neither peak nor comb a plain band-pass, built from its two edges alone', () => {
		const white = noise(MS, MS, 3)
		const edges: Band = { low_hz: BAND.low_hz, high_hz: BAND.high_hz }

		expect(banded(white, BAND)).toStrictEqual(banded(white, edges))
	})
})
