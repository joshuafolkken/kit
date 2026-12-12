import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_alert } from './run-board-sound-codec-cue-alert'

// The cue's chip notes: keyed on at least once, each note held a while. The rendered sound is pinned
// by `run-board-sound-codec-instruments.golden.test.ts`.

const { ALERT_GRIT_CHIP } = run_board_sound_codec_cue_alert

describe('run_board_sound_codec_cue_alert', () => {
	it('keys the cue on at least once, each note held a while', () => {
		expect(ALERT_GRIT_CHIP.length).toBeGreaterThan(0)

		for (const { note } of ALERT_GRIT_CHIP) expect(note.length).toBeGreaterThan(0)
	})
})
