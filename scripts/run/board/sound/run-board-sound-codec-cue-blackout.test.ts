import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_blackout } from './run-board-sound-codec-cue-blackout'

// The cue's chip note: keyed on once, held through the blackout, its envelope falling all the way.

const { BLACKOUT_CHIP } = run_board_sound_codec_cue_blackout

describe('run_board_sound_codec_cue_blackout', () => {
	it('keys one note on, held through the blackout', () => {
		expect(BLACKOUT_CHIP).toHaveLength(1)
		expect(BLACKOUT_CHIP[0]?.note.length).toBeGreaterThan(1000)
	})

	it('falls from its onset to silence, never rising again', () => {
		const envelope = BLACKOUT_CHIP[0]?.note.envelope
		const levels = Array.isArray(envelope) ? envelope.slice(1).map(([, level]) => level) : []

		expect(levels[0]).toBe(1)
		expect(levels.at(-1)).toBe(0)
		expect(levels.toSorted((left, right) => right - left)).toStrictEqual(levels)
	})
})
