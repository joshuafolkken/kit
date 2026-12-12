import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_close } from './run-board-sound-codec-close'
import { run_board_sound_codec_measured_fixture } from './run-board-sound-codec-measured-fixture'

// The codec closing's lines: every knot forward from the start, every pitch and level in range.

const { lines_problems_of } = run_board_sound_codec_measured_fixture
const { CLOSE_LINES } = run_board_sound_codec_close

describe('run_board_sound_codec_close', () => {
	it('keeps the closing’s lines in shape', () => {
		expect(CLOSE_LINES.length).toBeGreaterThan(0)
		expect(lines_problems_of(CLOSE_LINES)).toEqual([])
	})
})
