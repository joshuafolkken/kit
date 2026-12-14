import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_instruments_common } from './run-board-sound-codec-instruments-common'
import type { Measured } from './run-board-sound-codec-measured'

// The parts more than one codec cue shares; the cues built on them are pinned by
// `run-board-sound-codec-instruments.golden.test.ts`.

const { amplitude, hiss_note, measured_chips, rip_imaged, CONFIRM_RATE } =
	run_board_sound_codec_instruments_common
const PITCH = 1000
const LEVEL = 0.5
// One second at 44.1 kHz in 28-value blocks.
const MEASURED_LOOP_BLOCKS = 1575
const MEASURED: Measured = {
	lines: [
		{
			at: 10,
			pitch: [[0, PITCH]],
			level: [
				[0, 0],
				[50, LEVEL],
				[100, 0],
			],
		},
	],
	noise: { spectrum: [[500, 1500, 0]], knots: [[0, 1]], seed: 1, peak: LEVEL },
}

describe('run_board_sound_codec_instruments_common', () => {
	it('turns decibels into a linear amplitude', () => {
		expect(amplitude(0)).toBe(1)
		expect(amplitude(-20)).toBeCloseTo(0.1)
	})

	it('holds a static note as long as its envelope', () => {
		const note = hiss_note(
			[[500, 1500, 0]],
			[
				[0, 0],
				[120, 1],
				[300, 0],
			],
			40,
		)

		expect(note).toHaveLength(300)
		expect(note.at).toBe(40)
	})

	it('loops a measured line one second and plays its noise one-shot', () => {
		const chips = measured_chips(MEASURED)

		expect(chips.map(({ blocks }) => blocks)).toStrictEqual([MEASURED_LOOP_BLOCKS, 0])
		expect(chips[0]?.note.at).toBe(10)
	})

	it('adds each line its image folded under the sample rate', () => {
		const lines = rip_imaged([[1, LEVEL]], PITCH)

		expect(lines).toHaveLength(2)
		expect(lines[1]?.[0]).toBe((CONFIRM_RATE - PITCH) / PITCH)
	})
})
