import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_whine } from './run-board-sound-codec-cue-whine'

// The cue's chip notes: keyed on at least once, each note held a while. The rendered sound is pinned
// by `run-board-sound-codec-instruments.golden.test.ts`.

const { OPENING_WHINE_CHIP } = run_board_sound_codec_cue_whine

describe('run_board_sound_codec_cue_whine', () => {
	it('keys the cue on at least once, each note held a while', () => {
		expect(OPENING_WHINE_CHIP.length).toBeGreaterThan(0)

		for (const { note } of OPENING_WHINE_CHIP) expect(note.length).toBeGreaterThan(0)
	})
})
