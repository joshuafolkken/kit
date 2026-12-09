import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_measured_fixture } from './run-board-sound-codec-measured-fixture'
import { run_board_sound_codec_source_opening } from './run-board-sound-codec-source-opening'

// The OPENING's source models: every knot forward, every pitch, envelope and ratio in range, each
// envelope and noise reaching 0; the dial's voices at the PS1's 22 050 Hz rate with no images, the
// select's chirp a voice of its own, the call imaged, no static (it plays as measured).

const { source_problems_of } = run_board_sound_codec_measured_fixture
const { CONFIRM_ON, ENTER, SELECT } = run_board_sound_codec_source_opening
const DIAL_RATE = 22_050
// The select's chirp glides off the dial's 1762 Hz, its sidebands at fractions of it.
const CHIRP_SIDEBANDS = [0.916, 1.08, 1.143]
// Where the confirm-on's tone has settled: no event-locked noise after it (the scene's music was read as
// noise there before the capture floor was read beside it).
const CONFIRM_ON_TAIL_MS = 100

describe('run_board_sound_codec_source_opening', () => {
	it.each(Object.entries(run_board_sound_codec_source_opening))(
		'keeps %s in shape',
		(_name, source) => {
			expect(source_problems_of(source)).toEqual([])
		},
	)

	it('plays the dial at its rate with no images, the call imaged, and no static', () => {
		expect(CONFIRM_ON.voices.map(({ rate, imaged }) => [rate, imaged])).toEqual([
			[DIAL_RATE, undefined],
		])
		expect(ENTER.voices.every(({ imaged }) => imaged === true)).toBe(true)
		expect(Object.keys(run_board_sound_codec_source_opening)).not.toContain('HISS')
	})

	it('plays the select as a lead and a chirp whose pitch glides, its sidebands on it', () => {
		const [, chirp] = SELECT.voices
		const pitches = new Set(chirp?.pitch.map(([, hz]) => hz))
		const multiples = chirp?.harmonics.map(({ multiple }) => multiple) ?? []

		expect(SELECT.voices).toHaveLength(2)
		expect(pitches.size).toBeGreaterThan(1)
		expect(multiples).toEqual(expect.arrayContaining(CHIRP_SIDEBANDS))
	})

	it('keeps the confirm-on noise to its onset, none in its tail', () => {
		const [noise] = CONFIRM_ON.noises
		const last_sounding = Math.max(
			...(noise?.knots ?? []).filter(([, level]) => level > 0).map(([at]) => at),
		)

		expect(CONFIRM_ON.noises).toHaveLength(1)
		expect(last_sounding).toBeLessThan(CONFIRM_ON_TAIL_MS)
	})
})
