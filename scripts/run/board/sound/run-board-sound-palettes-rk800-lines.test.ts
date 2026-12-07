import { describe, expect, it } from 'vitest'
import { run_board_sound_palettes_rk800_lines } from './run-board-sound-palettes-rk800-lines'
import { run_board_sound_score } from './run-board-sound-score'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// The rk800 board's held lines: a source second placed on the NOTICE's time line by the wall's own
// events, and a line sounding at its measured level beside the shatter, eased to silence at the
// NOTICE's end. No WAV is written and no sound plays.

const { OFF, board_ms, held } = run_board_sound_palettes_rk800_lines
const { loudest } = run_board_sound_score
const { SAMPLE_RATE } = run_board_sound_shape
const { sound_samples } = run_board_sound_voice
// The scene's freeze, its wall cutting in and its shatter, in the source's seconds.
const FREEZE_AT = 197.5
const WALL_AT = 202.67
const SHATTER_AT = 218.12
const SHATTER_DB = -17
const SECOND_MS = 1000
const FULL = 0.2
const HZ = 100
const PRECISION = 3

describe('run_board_sound_palettes_rk800_lines.board_ms', () => {
	it('places the wall’s events on their ticks of the NOTICE', () => {
		expect([FREEZE_AT, WALL_AT, SHATTER_AT].map((second) => board_ms(second))).toStrictEqual([
			0, 550, 4000,
		])
	})

	it('places a second between two events straight between them', () => {
		expect(board_ms((FREEZE_AT + WALL_AT) / 2)).toBeCloseTo(275, PRECISION)
	})

	it('runs at the scene’s own pace after the shatter', () => {
		expect(board_ms(SHATTER_AT + 1)).toBeCloseTo(5000, PRECISION)
	})
})

describe('run_board_sound_palettes_rk800_lines.held', () => {
	it('sounds a line at the shatter’s level as loud as the shatter, for the whole length', () => {
		const sound = held([{ hz: HZ, points: [[FREEZE_AT, SHATTER_DB]] }], SECOND_MS, FULL)

		expect(sound.peak).toBeCloseTo(FULL, PRECISION)
		expect(sound_samples(sound)).toHaveLength(SAMPLE_RATE)
	})

	it('keeps a line that is off silent', () => {
		expect(held([{ hz: HZ, points: [[FREEZE_AT, OFF]] }], SECOND_MS, FULL).peak).toBe(0)
	})

	it('raises a line straight from one measured level to the next', () => {
		const points = [
			[FREEZE_AT, OFF],
			[WALL_AT, SHATTER_DB],
		] as const
		const samples = sound_samples(held([{ hz: HZ, points }], SECOND_MS, FULL))
		const tenth = SAMPLE_RATE / 10

		expect(loudest(samples.slice(0, tenth))).toBeLessThan(loudest(samples.slice(tenth, tenth * 2)))
	})

	it('eases every line to silence over the last half second', () => {
		const samples = sound_samples(
			held([{ hz: HZ, points: [[FREEZE_AT, SHATTER_DB]] }], SECOND_MS, 1),
		)
		const last = samples.slice(-SAMPLE_RATE / 100)

		expect(loudest(last)).toBeLessThan(0.01)
		expect(loudest(samples.slice(0, SAMPLE_RATE / 2))).toBeCloseTo(1, PRECISION)
	})
})
