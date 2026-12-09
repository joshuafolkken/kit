import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_measured_fixture } from './run-board-sound-codec-measured-fixture'
import { run_board_sound_codec_source_opening } from './run-board-sound-codec-source-opening'

// The OPENING's source models: every knot forward, every pitch, envelope and ratio in range, each
// envelope and noise reaching 0; the dial's confirm at the PS1's 22 050 Hz rate with no images, the
// call imaged; none for the sounds that play as measured.

const { source_problems_of } = run_board_sound_codec_measured_fixture
const { CONFIRM, ENTER } = run_board_sound_codec_source_opening
const DIAL_RATE = 22_050

describe('run_board_sound_codec_source_opening', () => {
	it.each(Object.entries(run_board_sound_codec_source_opening))(
		'keeps %s in shape',
		(_name, source) => {
			expect(source_problems_of(source)).toEqual([])
		},
	)

	it('plays the dial’s confirm at its rate with no images and the call imaged', () => {
		expect(CONFIRM.voices.map(({ rate, imaged }) => [rate, imaged])).toEqual([
			[DIAL_RATE, undefined],
		])
		expect(ENTER.voices.every(({ imaged }) => imaged === true)).toBe(true)
	})

	it('has a source model for the confirm as it locks, the ring and the whine alone', () => {
		expect(Object.keys(run_board_sound_codec_source_opening)).toStrictEqual([
			'CONFIRM',
			'ENTER',
			'WHINE',
		])
	})
})
