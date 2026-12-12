import { describe, expect, it } from 'vitest'
import { run_board_sound_palettes_rk800_wall } from './run-board-sound-palettes-rk800-wall'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// The rk800 board's NOTICE sounds, the wall of orders breaking: each sound's level under the
// shatter's, and each as long as its parts make it. No WAV is written and no sound plays.

const WALL = run_board_sound_palettes_rk800_wall
const MS_PER_SECOND = 1000

function ms_of(sound: Sound): number {
	const { length } = run_board_sound_voice.sound_samples(sound)

	return Math.round((length * MS_PER_SECOND) / run_board_sound_shape.SAMPLE_RATE)
}

describe('run_board_sound_palettes_rk800_wall.LEVEL', () => {
	it('keeps every sound under the shatter, the crashes’ crack the loudest of them', () => {
		const levels = Object.values(WALL.LEVEL)

		expect(Math.max(...levels)).toBe(WALL.LEVEL.crack)
		expect(WALL.LEVEL.crack).toBeLessThan(WALL.SHATTER.peak)
	})

	it('sounds the second crash louder than the first', () => {
		expect(WALL.LEVEL.crash_two).toBeGreaterThan(WALL.LEVEL.crash_one)
	})
})

describe('run_board_sound_palettes_rk800_wall sounds', () => {
	it('holds the second crash longer than the first, each dying over a second', () => {
		expect([ms_of(WALL.CRASH_ONE), ms_of(WALL.CRASH_TWO)]).toStrictEqual([1325, 1575])
	})

	it('lasts the stutter, the lead-in and the objective as long as their last grain ends', () => {
		const sounds = [WALL.STUTTER, WALL.LEAD, WALL.OBJECTIVE]

		expect(sounds.map((sound) => ms_of(sound))).toStrictEqual([825, 365, 280])
	})

	it('sounds the shatter whole and the colour and the objective at their own levels', () => {
		const sounds = [WALL.SHATTER, WALL.COLOUR, WALL.OBJECTIVE]

		expect(sounds.map(({ peak }) => peak)).toStrictEqual([
			1,
			WALL.LEVEL.colour,
			WALL.LEVEL.objective,
		])
	})

	it('brings the cracks’ grains closer and closer to the peak', () => {
		const before = WALL.CRACKLE_BEFORE_MS

		expect(before).toStrictEqual(before.toSorted((left, right) => right - left))
		expect(ms_of(WALL.CRACKLE_GRAIN)).toBeLessThan(before.at(-2) ?? 0)
	})
})
