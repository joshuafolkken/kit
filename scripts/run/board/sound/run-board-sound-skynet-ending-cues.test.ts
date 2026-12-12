import { run_board_theme_skynet_ending_times } from '#scripts/run/board/theme/skynet/run-board-theme-skynet-ending-times'
import { describe, expect, it } from 'vitest'
import type { Cue } from './run-board-sound-score'
import { run_board_sound_skynet_ending } from './run-board-sound-skynet-ending'
import { run_board_sound_skynet_ending_cues } from './run-board-sound-skynet-ending-cues'
import { run_board_sound_skynet_fixture } from './run-board-sound-skynet-fixture'
import { run_board_sound_voice } from './run-board-sound-voice'

// The skynet ENDING's cues on the film's own instants within the shot: the typing ticks and the
// steady tone from its start, four bursts, the Λ and the shutdown, at the scene's balance.

const { ENDING_CUES } = run_board_sound_skynet_ending_cues
const { LAMBDA, SHUTDOWN } = run_board_sound_skynet_ending
const { SHOT, SOUND_AT } = run_board_theme_skynet_ending_times
const { ms_of_sound, runs_of } = run_board_sound_skynet_fixture
const TICK_EVERY_MS = 55.5

function cue(index: number): Cue {
	return ENDING_CUES[index] ?? { at_ms: -1, sound: { peak: 0, layers: [] } }
}

describe('run_board_sound_skynet_ending_cues times', () => {
	it('lays the ticks and the tone from the shot’s start, then the bursts, the Λ and the click', () => {
		expect(ENDING_CUES.map(({ at_ms }) => at_ms)).toStrictEqual([
			0,
			0,
			...SOUND_AT.bursts,
			SOUND_AT.lambda,
			SOUND_AT.click,
		])
	})

	it('lays four bursts on the film’s instants', () => {
		expect(SOUND_AT.bursts).toStrictEqual([180, 405, 1125, 1405])
		expect([SOUND_AT.lambda, SOUND_AT.click]).toStrictEqual([1745, 2665])
	})
})

describe('run_board_sound_skynet_ending_cues ticks and tone', () => {
	it('ticks at the train’s measured period up to the collapse', () => {
		const ticks = Math.ceil(SHOT.collapse / TICK_EVERY_MS)
		const starts = runs_of(run_board_sound_voice.sound_samples(cue(0).sound)).map(
			({ at_ms }) => at_ms,
		)

		expect(starts).toHaveLength(ticks)
		expect(starts.map((at_ms, index) => Math.abs(at_ms - index * TICK_EVERY_MS) < 1)).not.toContain(
			false,
		)
	})

	it('holds the steady tone to the line, out over its fade', () => {
		expect(ms_of_sound(cue(1).sound)).toBe(SHOT.line + 50)
	})
})

describe('run_board_sound_skynet_ending_cues sounds and balance', () => {
	it('plays the Λ and the shutdown as built, at their levels in the scene', () => {
		expect(cue(6).sound).toStrictEqual({ ...LAMBDA, peak: 0.0251 })
		expect(cue(7).sound).toStrictEqual({ ...SHUTDOWN, peak: 0.1 })
	})

	it('sets each element beside the first sweep, the loudest', () => {
		const peaks = ENDING_CUES.map(({ sound }) => sound.peak)

		expect(peaks.slice(0, 2)).toStrictEqual([0.0261, 0.003])
		expect(peaks.slice(2, 6).map((peak) => Math.round((peak / 0.1) * 100) / 100)).toStrictEqual([
			1, 0.55, 0.91, 0.73,
		])
		expect(Math.max(...peaks)).toBe(0.1)
	})
})
