import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_close } from './run-board-sound-codec-close'
import { run_board_sound_codec_console } from './run-board-sound-codec-console'
import { run_board_sound_codec_console_map } from './run-board-sound-codec-console-map'
import { run_board_sound_codec_measured, type Measured } from './run-board-sound-codec-measured'
import { run_board_sound_codec_measured_fixture } from './run-board-sound-codec-measured-fixture'
import { run_board_sound_codec_source, type Source } from './run-board-sound-codec-source'
import type { BodyPart } from './run-board-sound-flux-body'
import type { Samples } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// A cue read into console notes plays as its measured or source sound does: the same pitch, envelope
// and noise, so a cue with no instrument fitted of its own keeps its sound.

const { measured_notes, measured_sound, source_notes, source_sound } =
	run_board_sound_codec_console_map
const { sound_samples } = run_board_sound_voice
const PEAK = 0.2
const CLOSE_DIGITS = 6

const NOISE: BodyPart = {
	spectrum: [[2000, 6000, 0]],
	knots: [
		[0, 0.5],
		[60, 1],
		[120, 0],
	],
	seed: 7,
	peak: 0.3,
}

// The codec closing's measured lines over a noise of its own.
const MEASURED: Measured = { lines: run_board_sound_codec_close.CLOSE_LINES, noise: NOISE }

// A falling two-harmonic voice played as a sample at its rate, imaged, over the same noise.
const SOURCE: Source = {
	voices: [
		{
			at: 0,
			pitch: [
				[0, 880],
				[100, 660],
			],
			envelope: [
				[0, 1],
				[100, 0],
			],
			harmonics: [
				{ multiple: 1, ratio: [[0, 1]] },
				{ multiple: 2, ratio: [[0, 0.5]] },
			],
			rate: 22_050,
			imaged: true,
		},
	],
	noises: [NOISE],
}

function samples_close(first: Samples, second: Samples): boolean {
	return (
		first.length === second.length &&
		first.every((value, index) => Math.abs(value - (second[index] ?? 0)) < 1e-4)
	)
}

describe('run_board_sound_codec_console_map fixtures', () => {
	it('reads well-formed knots in both fixtures', () => {
		expect(run_board_sound_codec_measured_fixture.problems_of(MEASURED)).toStrictEqual([])
		expect(run_board_sound_codec_measured_fixture.source_problems_of(SOURCE)).toStrictEqual([])
	})
})

describe('run_board_sound_codec_console_map', () => {
	it('reads each measured line as a sine note on its pitch and the noise as a grain', () => {
		const notes = measured_notes(MEASURED)
		const tones = notes.filter(({ instrument }) => instrument.harmonics.length > 0)

		expect(tones).toHaveLength(MEASURED.lines.length)
		expect(tones[0]?.instrument.harmonics).toEqual([[1, 1]])
		expect(notes.at(-1)?.instrument.grain?.level).toBeCloseTo(MEASURED.noise.peak, CLOSE_DIGITS)
	})

	it('reads a source voice at its rate, imaged as it is', () => {
		const instruments = source_notes(SOURCE).map(({ instrument }) => instrument)
		const multiples = SOURCE.voices.map(({ harmonics }) =>
			harmonics.map(({ multiple }) => multiple),
		)

		expect(instruments[0]).toMatchObject({ rate: SOURCE.voices[0]?.rate, imaged: true })
		expect(instruments.slice(0, 1).map(({ harmonics }) => harmonics.map(([at]) => at))).toEqual(
			multiples,
		)
	})

	it('plays a measured sound on the console as it measured', () => {
		const console_samples = sound_samples(measured_sound(MEASURED, PEAK))
		const measured_samples = sound_samples(run_board_sound_codec_measured.sound_of(MEASURED, PEAK))

		expect(samples_close(console_samples, measured_samples)).toBe(true)
	})

	it('plays a source on the console at its peak', () => {
		const sound = source_sound(SOURCE, PEAK)
		const direct = run_board_sound_codec_source.sound_of(SOURCE, PEAK)

		expect(sound.peak).toBe(PEAK)
		expect(sound.layers).toHaveLength(direct.layers.length)
		const { noises } = run_board_sound_codec_console.source_of(source_notes(SOURCE))

		expect(noises).toHaveLength(SOURCE.noises.length)
	})
})
