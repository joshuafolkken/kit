import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_track } from './run-board-sound-flux-track'
import { run_board_sound_shape } from './run-board-sound-shape'

// A clip's noise rebuilt from its band levels, its bangs, and the cuts the board's moments make of it.

const { bangs, cut, track_samples } = run_board_sound_flux_track
const { SAMPLE_RATE } = run_board_sound_shape
const MS_PER_SECOND = 1000
const TRACK = {
	step_ms: 50,
	seed: 7,
	bands: [[150, 500, [-30, -20, -40]] as const],
}

function samples_in(ms: number): number {
	return Math.round((ms * SAMPLE_RATE) / MS_PER_SECOND)
}

describe('run_board_sound_flux_track', () => {
	it('cuts a stretch out by its moments', () => {
		const samples = new Float64Array(samples_in(1000)).fill(1)

		expect(cut(samples, 200, 700)).toHaveLength(samples_in(500))
		expect(cut(samples, -50, 100)).toHaveLength(samples_in(100))
	})

	it('bangs at each start, silent before the first', () => {
		const out = bangs([100, 300], 0.5, 60)

		expect(out).toHaveLength(samples_in(360))
		expect(out.slice(0, samples_in(100)).every((value) => value === 0)).toBe(true)
		expect(out.slice(samples_in(100)).some((value) => value !== 0)).toBe(true)
	})

	it('rebuilds a track once and hands the same samples back', () => {
		const once = track_samples(TRACK)

		expect(track_samples(TRACK)).toBe(once)
		expect(once.some((value) => value !== 0)).toBe(true)
	})
})
