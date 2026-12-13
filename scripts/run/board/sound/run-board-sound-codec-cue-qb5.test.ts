import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_qb5 } from './run-board-sound-codec-cue-qb5'

// The cue's chip notes: keyed on at least once, each note held a while. The rendered sound is pinned
// by `run-board-sound-codec-instruments.golden.test.ts`.

const { QB5_SPARK_CHIP } = run_board_sound_codec_cue_qb5

describe('run_board_sound_codec_cue_qb5', () => {
	it('keys the cue on at least once, each note held a while', () => {
		expect(QB5_SPARK_CHIP.length).toBeGreaterThan(0)

		for (const { note } of QB5_SPARK_CHIP) expect(note.length).toBeGreaterThan(0)
	})
})
