import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_measured_fixture } from './run-board-sound-codec-measured-fixture'
import { run_board_sound_codec_source_opening } from './run-board-sound-codec-source-opening'

// The OPENING's source models: every knot forward, every pitch, envelope and ratio in range, each
// envelope and noise reaching 0; the call imaged; none for the sounds that play as measured or as the
// inventory menu's confirm.

const { source_problems_of } = run_board_sound_codec_measured_fixture
const { ENTER } = run_board_sound_codec_source_opening

describe('run_board_sound_codec_source_opening', () => {
	it.each(Object.entries(run_board_sound_codec_source_opening))(
		'keeps %s in shape',
		(_name, source) => {
			expect(source_problems_of(source)).toEqual([])
		},
	)

	it('plays the call imaged', () => {
		expect(ENTER.voices.every(({ imaged }) => imaged === true)).toBe(true)
	})

	it('has a source model for the ring and the whine alone', () => {
		expect(Object.keys(run_board_sound_codec_source_opening)).toStrictEqual(['ENTER', 'WHINE'])
	})
})
