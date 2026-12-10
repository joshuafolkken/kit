import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_measured_fixture } from './run-board-sound-codec-measured-fixture'
import { run_board_sound_codec_over } from './run-board-sound-codec-over'

// The ending's measured sounds: every knot forward from the start, every pitch, level and band in
// range, the shot's upper noise included.

const { problems_of } = run_board_sound_codec_measured_fixture
const { BANG } = run_board_sound_codec_over

describe('run_board_sound_codec_over', () => {
	it.each(Object.entries(run_board_sound_codec_over))('keeps %s in shape', (_name, measured) => {
		expect(problems_of(measured)).toEqual([])
	})

	it('gives the shot its upper bands on their own envelope', () => {
		expect(BANG.upper).toBeDefined()
	})
})
