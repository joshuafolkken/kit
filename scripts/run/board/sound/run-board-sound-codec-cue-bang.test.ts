import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_bang } from './run-board-sound-codec-cue-bang'

// The cue's chip notes: keyed on at least once, each note held a while. The rendered sound is pinned
// by `run-board-sound-codec-instruments.golden.test.ts`.

const { SMALL_BANG_CHIP } = run_board_sound_codec_cue_bang

describe('run_board_sound_codec_cue_bang', () => {
	it('keys the cue on at least once, each note held a while', () => {
		expect(SMALL_BANG_CHIP.length).toBeGreaterThan(0)

		for (const { note } of SMALL_BANG_CHIP) expect(note.length).toBeGreaterThan(0)
	})
})
