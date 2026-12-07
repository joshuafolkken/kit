import { describe, expect, it } from 'vitest'
import { run_board_sound_palettes_rk800_lines } from './run-board-sound-palettes-rk800-lines'
import { run_board_sound_palettes_rk800_tones } from './run-board-sound-palettes-rk800-tones'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// The rk800 board's thin high tones under its NOTICE: two chords of thin sines, each measured in the
// source's order, next to silent beside the shatter. No WAV is written and no sound plays.

const { LINES, tones } = run_board_sound_palettes_rk800_tones
const { OFF } = run_board_sound_palettes_rk800_lines
const LOWEST_HZ = 3000
// The loudest a tone is measured at, in dB; the shatter stands at -17.
const LOUDEST_DB = -60
const SECOND_MS = 1000
const NOTICE_MS = 3000
const FULL = 0.22
const HUNDREDTH = 100

describe('run_board_sound_palettes_rk800_tones.LINES', () => {
	it('holds the first chord’s two tones and the second’s four, all high', () => {
		expect(LINES).toHaveLength(6)
		expect(LINES.every(({ hz }) => hz > LOWEST_HZ)).toBe(true)
	})

	it('measures each tone in the source’s order, every level far under the shatter’s', () => {
		const seconds = LINES.map(({ points }) => points.map(([second]) => second))
		const levels = LINES.flatMap(({ points }) => points.map(([, decibels]) => decibels))

		expect(seconds).toStrictEqual(
			seconds.map((each) => each.toSorted((left, right) => left - right)),
		)
		expect(levels.filter((level) => level !== OFF && level > LOUDEST_DB)).toStrictEqual([])
	})
})

describe('run_board_sound_palettes_rk800_tones.tones', () => {
	it('lays the tones as one sound as long as asked', () => {
		const sound = tones(SECOND_MS, FULL)

		expect(run_board_sound_voice.sound_samples(sound)).toHaveLength(
			run_board_sound_shape.SAMPLE_RATE,
		)
	})

	it('sounds them next to silent beside the shatter', () => {
		const { peak } = tones(NOTICE_MS, FULL)

		expect(peak).toBeGreaterThan(0)
		expect(peak).toBeLessThan(FULL / HUNDREDTH)
	})
})
