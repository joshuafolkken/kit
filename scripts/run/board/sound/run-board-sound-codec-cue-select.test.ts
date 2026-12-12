import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_select } from './run-board-sound-codec-cue-select'

// The cue's chip notes: keyed on at least once, each note held a while. The rendered sound is pinned
// by `run-board-sound-codec-instruments.golden.test.ts`.

const { SELECT_RIP_CHIP } = run_board_sound_codec_cue_select

describe('run_board_sound_codec_cue_select', () => {
	it('keys the cue on at least once, each note held a while', () => {
		expect(SELECT_RIP_CHIP.length).toBeGreaterThan(0)

		for (const { note } of SELECT_RIP_CHIP) expect(note.length).toBeGreaterThan(0)
	})
})
