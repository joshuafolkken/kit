import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_console } from './run-board-sound-codec-console'
import { run_board_sound_codec_console_map } from './run-board-sound-codec-console-map'
import { run_board_sound_codec_measured } from './run-board-sound-codec-measured'
import { run_board_sound_codec_msx } from './run-board-sound-codec-msx'
import { run_board_sound_codec_source } from './run-board-sound-codec-source'
import { run_board_sound_codec_source_confirm } from './run-board-sound-codec-source-confirm'
import type { Samples } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// A cue read into console notes plays as its measured or source sound does: the same pitch, envelope
// and noise, so SOUND 3 keeps every cue until an instrument of its own is fitted.

const { measured_notes, measured_sound, source_notes, source_sound } =
	run_board_sound_codec_console_map
const { TRILL } = run_board_sound_codec_msx
const { CONFIRM_NEXT } = run_board_sound_codec_source_confirm
const { sound_samples } = run_board_sound_voice
const PEAK = 0.2
const CLOSE_DIGITS = 6

function samples_close(first: Samples, second: Samples): boolean {
	return (
		first.length === second.length &&
		first.every((value, index) => Math.abs(value - (second[index] ?? 0)) < 1e-4)
	)
}

describe('run_board_sound_codec_console_map', () => {
	it('reads each measured line as a sine note on its pitch and the noise as a grain', () => {
		const notes = measured_notes(TRILL)
		const tones = notes.filter(({ instrument }) => instrument.harmonics.length > 0)

		expect(tones).toHaveLength(TRILL.lines.length)
		expect(tones[0]?.instrument.harmonics).toEqual([[1, 1]])
		expect(notes.at(-1)?.instrument.grain?.level).toBeCloseTo(TRILL.noise.peak, CLOSE_DIGITS)
	})

	it('reads a source voice at its rate, imaged as it is', () => {
		const instruments = source_notes(CONFIRM_NEXT).map(({ instrument }) => instrument)
		const multiples = CONFIRM_NEXT.voices.map(({ harmonics }) =>
			harmonics.map(({ multiple }) => multiple),
		)

		expect(instruments[0]).toMatchObject({ rate: CONFIRM_NEXT.voices[0]?.rate, imaged: true })
		expect(instruments.slice(0, 1).map(({ harmonics }) => harmonics.map(([at]) => at))).toEqual(
			multiples,
		)
	})

	it('plays a measured sound on the console as it measured', () => {
		const console_samples = sound_samples(measured_sound(TRILL, PEAK))
		const measured_samples = sound_samples(run_board_sound_codec_measured.sound_of(TRILL, PEAK))

		expect(samples_close(console_samples, measured_samples)).toBe(true)
	})

	it('plays a source on the console at its peak', () => {
		const sound = source_sound(CONFIRM_NEXT, PEAK)
		const direct = run_board_sound_codec_source.sound_of(CONFIRM_NEXT, PEAK)

		expect(sound.peak).toBe(PEAK)
		expect(sound.layers).toHaveLength(direct.layers.length)
		const { noises } = run_board_sound_codec_console.source_of(source_notes(CONFIRM_NEXT))

		expect(noises).toHaveLength(CONFIRM_NEXT.noises.length)
	})
})
