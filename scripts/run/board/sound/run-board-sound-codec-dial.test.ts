import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_dial } from './run-board-sound-codec-dial'
import { run_board_sound_codec_measured_fixture } from './run-board-sound-codec-measured-fixture'

// The dial's select lines: every knot forward from the start, every pitch and level in range.

const { lines_problems_of } = run_board_sound_codec_measured_fixture
const { SELECT_LINES } = run_board_sound_codec_dial

describe('run_board_sound_codec_dial', () => {
	it('keeps the select’s lines in shape', () => {
		expect(SELECT_LINES.length).toBeGreaterThan(0)
		expect(lines_problems_of(SELECT_LINES)).toEqual([])
	})
})
