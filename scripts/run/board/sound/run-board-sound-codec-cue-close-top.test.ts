import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_close_top } from './run-board-sound-codec-cue-close-top'

// The cue's chip notes: keyed on at least once, each note held a while. The rendered sound is pinned
// by `run-board-sound-codec-instruments.golden.test.ts`.

const { CLOSE_CLEAR_CHIP } = run_board_sound_codec_cue_close_top

describe('run_board_sound_codec_cue_close_top', () => {
	it('keys the cue on at least once, each note held a while', () => {
		expect(CLOSE_CLEAR_CHIP.length).toBeGreaterThan(0)

		for (const { note } of CLOSE_CLEAR_CHIP) expect(note.length).toBeGreaterThan(0)
	})
})
