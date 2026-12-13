import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_measured, type Measured } from './run-board-sound-codec-measured'
import { run_board_sound_voice } from './run-board-sound-voice'

// A measured codec sound as a sound: a layer per sine line, one for its noise, one more for its upper
// noise where given, its loudest sample at the peak asked for.

const { sound_of } = run_board_sound_codec_measured
const { sound_samples } = run_board_sound_voice
const PEAK = 0.5
const NOISE = {
	spectrum: [[1000, 4000, 0] as const],
	knots: [[0, 0] as const, [20, 1] as const, [60, 0] as const],
	seed: 3,
	peak: 0.01,
}
const LINE = {
	at: 10,
	pitch: [[0, 1000] as const],
	level: [[0, 0.2] as const, [40, 0] as const],
}
const MEASURED: Measured = { lines: [LINE, LINE], noise: NOISE }

function peak_of(samples: Float64Array): number {
	return Math.max(...Array.from(samples, (value) => Math.abs(value)))
}

describe('run_board_sound_codec_measured', () => {
	it('lays a layer per line and one for the noise', () => {
		expect(sound_of(MEASURED, PEAK).layers).toHaveLength(3)
	})

	it('lays the upper noise on a layer of its own', () => {
		expect(sound_of({ ...MEASURED, upper: NOISE }, PEAK).layers).toHaveLength(4)
	})

	it('renders the same sounding samples each time', () => {
		const one = sound_samples(sound_of(MEASURED, PEAK))

		expect(sound_samples(sound_of(MEASURED, PEAK))).toEqual(one)
		expect(peak_of(one)).toBeGreaterThan(0)
	})

	it('places the sound at the peak asked for', () => {
		expect(sound_of(MEASURED, PEAK).peak).toBe(PEAK)
	})
})
