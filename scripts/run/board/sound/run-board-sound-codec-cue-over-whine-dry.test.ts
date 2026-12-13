import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_over_whine_dry } from './run-board-sound-codec-cue-over-whine-dry'

// The cue's chip notes: keyed on at least once, each note held a while. The rendered sound is pinned
// by `run-board-sound-codec-instruments.golden.test.ts`.

const { OVER_DRY_CHIP } = run_board_sound_codec_cue_over_whine_dry

describe('run_board_sound_codec_cue_over_whine_dry', () => {
	it('keys the cue on at least once, each note held a while', () => {
		expect(OVER_DRY_CHIP.length).toBeGreaterThan(0)

		for (const { note } of OVER_DRY_CHIP) expect(note.length).toBeGreaterThan(0)
	})
})
