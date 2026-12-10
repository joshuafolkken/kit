import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_measured_fixture } from './run-board-sound-codec-measured-fixture'
import { run_board_sound_codec_source_confirm } from './run-board-sound-codec-source-confirm'

// SOUND 2's confirm: in shape, the dial voice at the PS1's rate, imaged, harmonics 1-6 alone.

const { source_problems_of } = run_board_sound_codec_measured_fixture
const { CONFIRM_NEXT } = run_board_sound_codec_source_confirm
const DIAL_HZ = 1762
const DIAL_RATE = 22_050
const HARMONICS = [1, 2, 3, 4, 5, 6]

describe('run_board_sound_codec_source_confirm', () => {
	it('keeps the confirm in shape', () => {
		expect(source_problems_of(CONFIRM_NEXT)).toEqual([])
	})

	it('plays the dial voice at its rate, imaged, its first six harmonics alone', () => {
		const [voice] = CONFIRM_NEXT.voices

		expect(CONFIRM_NEXT.voices).toHaveLength(1)
		expect(voice?.pitch.map(([, hz]) => hz)).toEqual([DIAL_HZ, DIAL_HZ])
		expect([voice?.rate, voice?.imaged]).toEqual([DIAL_RATE, true])
		expect(voice?.harmonics.map(({ multiple }) => multiple)).toEqual(HARMONICS)
	})
})
