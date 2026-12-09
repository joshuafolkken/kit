import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_measured_fixture } from './run-board-sound-codec-measured-fixture'
import { run_board_sound_codec_source_over } from './run-board-sound-codec-source-over'

// The game over's source models: every knot forward, every pitch, envelope and ratio in range, each
// envelope and noise reaching 0; the whine's hiss gliding with its fall, the shot's noise in two.

const { source_problems_of } = run_board_sound_codec_measured_fixture
const { BANG, OVER_WHINE } = run_board_sound_codec_source_over

describe('run_board_sound_codec_source_over', () => {
	it.each(Object.entries(run_board_sound_codec_source_over))(
		'keeps %s in shape',
		(_name, source) => {
			expect(source_problems_of(source)).toEqual([])
		},
	)

	it('glides the whine’s hiss and splits the shot’s noise at 6 kHz', () => {
		expect(OVER_WHINE.noises[0]?.glide).toBeDefined()
		expect(BANG.noises).toHaveLength(2)
	})
})
