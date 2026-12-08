import { run_board_sound_codec_calls } from './run-board-sound-codec-calls'
import { run_board_sound_codec_measured } from './run-board-sound-codec-measured'
import { run_board_sound_codec_msx } from './run-board-sound-codec-msx'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// The codec theme's voices, rebuilt from the user's clips (`run-board-sound-codec-*.ts`): a letter
// types as the MSX Metal Gear's tick (E-9T5MpXftg 18.318 s, the user's pick for a ROW's typing; a
// theme types with one voice, so every part types with it), and a typed line ends on the codec
// closing (uTocTDcE0PY 42.36 s), the user's pick for the typed end.

const { quieted, sound_of } = run_board_sound_codec_measured
const { CLOSE } = run_board_sound_codec_calls
const { TICK } = run_board_sound_codec_msx
const { voice_wav } = run_board_sound_shape
const TYPING_PEAK = 0.14
const TYPED_PEAK = 0.16
// The typed end's noise in dB under its measured level, so its tones lead in the OPENING it ends (the
// user: the noise sat far too loud against them); its noise carries part of the closing, so it is
// kept far under rather than dropped. The measured level stays in its data as the record.
const TYPED_NOISE_DB = -20
// A tick every second letter: one each letter ran into a continuous noise (the user, 2026-12-08). The
// clip ticks about 15 a second, between a letter's pace and every second letter's; a tick dies before
// the next letter, so every second letter keeps the ticks apart.
const TICK_EVERY = 2

// The tick a letter: the clip's tick, measured from its onset.
function tick(): Samples {
	return run_board_sound_voice.sound_samples(sound_of(TICK, 1))
}

// The codec closing, whole, its noise far under its tones.
function closing(): Samples {
	return run_board_sound_voice.sound_samples(sound_of(quieted(CLOSE, TYPED_NOISE_DB), 1))
}

function typing_wav(letter_ms: number, directory?: string): string | undefined {
	const voice = { name: 'codec-typing', peak: TYPING_PEAK, part: tick, every: TICK_EVERY }

	return run_board_sound_shape.typing_wav(voice, letter_ms, directory)
}

function typed_wav(directory?: string): string | undefined {
	return voice_wav({ name: 'codec-typed', key: '', peak: TYPED_PEAK, render: closing }, directory)
}

const run_board_sound_codec = { closing, tick, typed_wav, typing_wav }

export { run_board_sound_codec }
