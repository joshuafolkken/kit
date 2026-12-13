import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_hiss } from './run-board-sound-codec-cue-hiss'

// The cue's chip notes: keyed on at least once, each note held a while. The rendered sound is pinned
// by `run-board-sound-codec-instruments.golden.test.ts`.

const { HISS_CHIP } = run_board_sound_codec_cue_hiss

describe('run_board_sound_codec_cue_hiss', () => {
	it('keys the cue on at least once, each note held a while', () => {
		expect(HISS_CHIP.length).toBeGreaterThan(0)

		for (const { note } of HISS_CHIP) expect(note.length).toBeGreaterThan(0)
	})
})
