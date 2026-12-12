import { run_board_sound_shape, type Samples, type Voice } from './run-board-sound-shape'
import { run_board_sound_typing } from './run-board-sound-typing'
import { run_board_sound_wav } from './run-board-sound-wav'

// A theme voice's WAVs, written once under the sounds directory: the file-writing half of
// `run-board-sound-shape.ts`, kept apart so the building blocks carry no I/O.

const { SAMPLE_RATE, pcm, released } = run_board_sound_shape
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

// A typing loop: `part` once every `every` letters, so a press sounds through to the next one.
function looped(part: Samples, letter_ms: number, every = 1): Samples {
	const unit = released(part, letter_ms * every)
	const presses = Math.round(LOOP_LETTERS / every)
	const out = new Float64Array(unit.length * presses)

	for (let press = 0; press < presses; press += 1) out.set(unit, press * unit.length)

	return out
}

// A theme's typing voice: its `part`, pressed once every `every` letters (each letter where none).
type TypingVoice = Omit<Voice, 'key' | 'render'> & { part: () => Samples; every?: number }

// A theme's typing WAV: its `part` at `letter_ms` a letter, once every `every` letters.
function typing_wav(voice: TypingVoice, letter_ms: number, directory?: string): string | undefined {
	const { name, peak, part, every = 1 } = voice
	const key = every === 1 ? String(letter_ms) : `${String(letter_ms)}x${String(every)}`

	return voice_wav(
		{ name, peak, key, render: looped.bind(undefined, part(), letter_ms, every) },
		directory,
	)
}

const run_board_sound_shape_wav = { looped, typing_wav, voice_wav }

export { run_board_sound_shape_wav }
