import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_measured_fixture } from './run-board-sound-codec-measured-fixture'
import { run_board_sound_codec_trill } from './run-board-sound-codec-trill'

// The MSX trill as read off its clip: its line's knots forward from the start, every pitch and level in
// range, and its leftover noise's level a level that dies away.

const { is_level, lines_problems_of } = run_board_sound_codec_measured_fixture
const { TRILL_LINE, TRILL_NOISE } = run_board_sound_codec_trill

describe('run_board_sound_codec_trill', () => {
	it('keeps the trill’s line in shape', () => {
		expect(lines_problems_of([TRILL_LINE])).toEqual([])
	})

	it('keeps the leftover noise a level in range that ends silent', () => {
		expect(is_level(TRILL_NOISE.knots)).toBe(true)
		expect(TRILL_NOISE.knots.at(-1)?.[1]).toBe(0)
		expect(TRILL_NOISE.peak).toBeGreaterThan(0)
		expect(TRILL_NOISE.peak).toBeLessThanOrEqual(1)
	})
})
