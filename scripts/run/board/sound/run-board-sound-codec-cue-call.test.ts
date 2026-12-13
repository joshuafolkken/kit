import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_call } from './run-board-sound-codec-cue-call'

// The cue's chip notes: keyed on at least once, each note held a while. The rendered sound is pinned
// by `run-board-sound-codec-instruments.golden.test.ts`.

const { RING_CHIP } = run_board_sound_codec_cue_call

describe('run_board_sound_codec_cue_call', () => {
	it('keys the cue on at least once, each note held a while', () => {
		expect(RING_CHIP.length).toBeGreaterThan(0)

		for (const { note } of RING_CHIP) expect(note.length).toBeGreaterThan(0)
	})
})
