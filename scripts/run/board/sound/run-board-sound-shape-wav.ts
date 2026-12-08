import { run_board_sound_shape, type Samples, type Voice } from './run-board-sound-shape'
import { run_board_sound_typing } from './run-board-sound-typing'
import { run_board_sound_wav } from './run-board-sound-wav'

// A theme voice's WAVs, written once under the sounds directory: the file-writing half of
// `run-board-sound-shape.ts`, kept apart so the building blocks carry no I/O.

const { SAMPLE_RATE, fitted, pcm } = run_board_sound_shape
// A typing loop's letters: the teletype trill's pairs, so at its pace it lasts as long.
const LOOP_LETTERS = run_board_sound_typing.TRILL_PAIRS

// The voice's WAV path, written once under the sounds directory.
function voice_wav(voice: Voice, directory?: string): string | undefined {
	return run_board_sound_wav.resolved_samples(
		{
			name: voice.name,
			key: voice.key,
			sample_rate: SAMPLE_RATE,
			render: () => pcm(voice.render(), voice.peak),
		},
		directory,
	)
}

// A typing loop: `part` once a letter.
function looped(part: Samples, letter_ms: number): Samples {
	const unit = fitted(part, letter_ms)
	const out = new Float64Array(unit.length * LOOP_LETTERS)

	for (let letter = 0; letter < LOOP_LETTERS; letter += 1) out.set(unit, letter * unit.length)

	return out
}

// A theme's typing WAV: its `part` once a letter at `letter_ms`.
function typing_wav(
	voice: Omit<Voice, 'key' | 'render'> & { part: () => Samples },
	letter_ms: number,
	directory?: string,
): string | undefined {
	const { name, peak, part } = voice

	return voice_wav(
		{ name, peak, key: String(letter_ms), render: looped.bind(undefined, part(), letter_ms) },
		directory,
	)
}

const run_board_sound_shape_wav = { looped, typing_wav, voice_wav }

export { run_board_sound_shape_wav }
