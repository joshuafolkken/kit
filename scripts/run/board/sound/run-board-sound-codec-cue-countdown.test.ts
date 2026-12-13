import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_countdown } from './run-board-sound-codec-cue-countdown'

// The cue's chip notes: keyed on at least once, each note held a while. The rendered sound is pinned
// by `run-board-sound-codec-instruments.golden.test.ts`.

const { COUNTDOWN_CHIP } = run_board_sound_codec_cue_countdown

describe('run_board_sound_codec_cue_countdown', () => {
	it('keys the cue on at least once, each note held a while', () => {
		expect(COUNTDOWN_CHIP.length).toBeGreaterThan(0)

		for (const { note } of COUNTDOWN_CHIP) expect(note.length).toBeGreaterThan(0)
	})
})
