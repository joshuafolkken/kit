import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_measured_fixture } from './run-board-sound-codec-measured-fixture'
import { run_board_sound_codec_msx } from './run-board-sound-codec-msx'

// The MSX sounds' measured values: every knot forward from the start, every pitch, level and band in
// range.

const { problems_of } = run_board_sound_codec_measured_fixture

describe('run_board_sound_codec_msx', () => {
	it.each(Object.entries(run_board_sound_codec_msx))('keeps %s in shape', (_name, measured) => {
		expect(problems_of(measured)).toEqual([])
	})
})
