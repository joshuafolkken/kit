import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_radar_clear } from './run-board-sound-codec-cue-radar-clear'

// The cue's chip notes: keyed on at least once, each note held a while. The rendered sound is pinned
// by `run-board-sound-codec-instruments.golden.test.ts`.

const { RADAR_CLEAR_CHIP } = run_board_sound_codec_cue_radar_clear

describe('run_board_sound_codec_cue_radar_clear', () => {
	it('keys the cue on at least once, each note held a while', () => {
		expect(RADAR_CLEAR_CHIP.length).toBeGreaterThan(0)

		for (const { note } of RADAR_CLEAR_CHIP) expect(note.length).toBeGreaterThan(0)
	})
})
