import { describe, expect, it } from 'vitest'
import { run_board_sound_palettes_rk800_bed } from './run-board-sound-palettes-rk800-bed'
import { run_board_sound_palettes_rk800_lines } from './run-board-sound-palettes-rk800-lines'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// The rk800 board's held low lines under its NOTICE: six lines, each measured in the source's order
// and under the shatter's level, laid as one sound as long as the NOTICE. No WAV is written and no
// sound plays.

const { LINES, bed } = run_board_sound_palettes_rk800_bed
const { OFF } = run_board_sound_palettes_rk800_lines
const SHATTER_DB = -17
const HIGHEST_HZ = 800
const SECOND_MS = 1000
const FULL = 0.22

describe('run_board_sound_palettes_rk800_bed.LINES', () => {
	it('holds six lines, a low chord and one line under 800 Hz', () => {
		expect(LINES).toHaveLength(6)
		expect(LINES.every(({ hz }) => hz > 0 && hz < HIGHEST_HZ)).toBe(true)
	})

	it('measures each line in the source’s order, every level under the shatter’s', () => {
		const seconds = LINES.map(({ points }) => points.map(([second]) => second))
		const levels = LINES.flatMap(({ points }) => points.map(([, decibels]) => decibels))

		expect(seconds).toStrictEqual(
			seconds.map((each) => each.toSorted((left, right) => left - right)),
		)
		expect(levels.filter((level) => level !== OFF && level >= SHATTER_DB)).toStrictEqual([])
	})
})

describe('run_board_sound_palettes_rk800_bed.bed', () => {
	it('lays the lines as one sound as long as asked, heard but under the shatter', () => {
		const sound = bed(SECOND_MS, FULL)

		expect(run_board_sound_voice.sound_samples(sound)).toHaveLength(
			run_board_sound_shape.SAMPLE_RATE,
		)
		expect(sound.peak).toBeGreaterThan(0)
		expect(sound.peak).toBeLessThan(FULL)
	})
})
