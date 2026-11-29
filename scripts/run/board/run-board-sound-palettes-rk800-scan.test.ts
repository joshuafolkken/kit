import { describe, expect, it } from 'vitest'
import { run_board_sound_palettes_rk800_scan } from './run-board-sound-palettes-rk800-scan'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// The rk800 board's investigation sounds: each as long as measured, the gauge's steps growing
// louder, and every sound under the loudest. No WAV is written and no sound plays.

const SCAN = run_board_sound_palettes_rk800_scan
const MS_PER_SECOND = 1000
const TOP = 0.11
const PROGRESS_TOP = 0.09
const STEPS = 19

function ms_of(sound: Sound): number {
	const { length } = run_board_sound_voice.sound_samples(sound)

	return Math.round((length * MS_PER_SECOND) / run_board_sound_shape.SAMPLE_RATE)
}

describe('run_board_sound_palettes_rk800_scan', () => {
	it('steps the gauge nineteen times, each louder than the one before', () => {
		const peaks = SCAN.GAUGE_STEPS.map(({ peak }) => peak)

		expect(peaks).toHaveLength(STEPS)
		expect(peaks).toStrictEqual(peaks.toSorted((left, right) => left - right))
	})

	it('keeps every sound under the loudest, scan mode’s boom, and PROGRESS’s under scan enter', () => {
		const { GAUGE_STEPS, ...rest } = SCAN
		const sounds = Object.values(rest).filter((each) => typeof each !== 'function')
		const peaks = [...sounds, ...GAUGE_STEPS].map(({ peak }) => peak)

		expect(Math.max(...peaks)).toBe(SCAN.MODE_EXIT.peak)
		expect(SCAN.MODE_EXIT.peak).toBe(TOP)
		expect(SCAN.SCAN_ENTER.peak).toBe(PROGRESS_TOP)
	})

	it('lasts each sound as long as its last part ends', () => {
		const sounds = [SCAN.RETICLE_LAND, SCAN.ANALYSIS_COMPLETE, SCAN.PADLOCK_OPEN, SCAN.RECON_EXIT]

		expect(sounds.map((sound) => ms_of(sound))).toStrictEqual([188, 880, 600, 420])
	})
})
