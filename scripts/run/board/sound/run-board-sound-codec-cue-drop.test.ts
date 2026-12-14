import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_drop } from './run-board-sound-codec-cue-drop'

// The cue's chip notes: keyed on at least once, each note held a while. The rendered sound is pinned
// by `run-board-sound-codec-instruments.golden.test.ts`.

const { DROP_CHIP } = run_board_sound_codec_cue_drop

describe('run_board_sound_codec_cue_drop', () => {
	it('keys the cue on at least once, each note held a while', () => {
		expect(DROP_CHIP.length).toBeGreaterThan(0)

		for (const { note } of DROP_CHIP) expect(note.length).toBeGreaterThan(0)
	})
})
