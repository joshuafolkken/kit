import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_measured_fixture } from './run-board-sound-codec-measured-fixture'
import { run_board_sound_codec_menu } from './run-board-sound-codec-menu'

// The menu's chime lines: every knot forward from the start, every pitch and level in range.

const { lines_problems_of } = run_board_sound_codec_measured_fixture
const { QB5_LINES } = run_board_sound_codec_menu

describe('run_board_sound_codec_menu', () => {
	it('keeps the chime’s lines in shape', () => {
		expect(QB5_LINES.length).toBeGreaterThan(0)
		expect(lines_problems_of(QB5_LINES)).toEqual([])
	})
})
