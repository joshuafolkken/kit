import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_confirm_on } from './run-board-sound-codec-cue-confirm-on'

// The cue's chip notes: keyed on at least once, each note held a while. The rendered sound is pinned
// by `run-board-sound-codec-instruments.golden.test.ts`.

const { CONFIRM_ON_RIP_CHIP } = run_board_sound_codec_cue_confirm_on

describe('run_board_sound_codec_cue_confirm_on', () => {
	it('keys the cue on at least once, each note held a while', () => {
		expect(CONFIRM_ON_RIP_CHIP.length).toBeGreaterThan(0)

		for (const { note } of CONFIRM_ON_RIP_CHIP) expect(note.length).toBeGreaterThan(0)
	})
})
