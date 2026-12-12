import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_dial } from './run-board-sound-codec-dial'
import { run_board_sound_codec_measured_fixture } from './run-board-sound-codec-measured-fixture'

// The dial's measured sounds: every knot forward from the start, every pitch, level and band in range.

const { problems_of } = run_board_sound_codec_measured_fixture

describe('run_board_sound_codec_dial', () => {
	it.each(Object.entries(run_board_sound_codec_dial))('keeps %s in shape', (_name, measured) => {
		expect(problems_of(measured)).toEqual([])
	})
})
