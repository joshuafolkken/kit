import { run_board_sound_codec_calls } from './run-board-sound-codec-calls'
import { run_board_sound_codec_measured } from './run-board-sound-codec-measured'
import { run_board_sound_codec_menu } from './run-board-sound-codec-menu'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// The codec theme's voices, rebuilt from the user's clips (`run-board-sound-codec-*.ts`): a letter
// types as the main menu's faint tick (qbWCYrofB64 0.64 s), and a typed line ends on the codec
// closing (uTocTDcE0PY 42.36 s), the user's pick for the typed end.

const { sound_of } = run_board_sound_codec_measured
const { CLOSE } = run_board_sound_codec_calls
const { QB1 } = run_board_sound_codec_menu
const { SAMPLE_RATE, voice_wav } = run_board_sound_shape
const MS_PER_SECOND = 1000
const TYPING_PEAK = 0.14
const TYPED_PEAK = 0.16
// The tick's silent lead-in on the clip, cut so each letter starts on its onset.
const TICK_ONSET_MS = 30
// A tick every second letter: one each letter ran into a continuous noise (the user, 2026-12-08).
const TICK_EVERY = 2

// The tick a letter: the clip's tick from its onset.
function tick(): Samples {
	const onset = Math.round((TICK_ONSET_MS * SAMPLE_RATE) / MS_PER_SECOND)

	return run_board_sound_voice.sound_samples(sound_of(QB1, 1)).subarray(onset)
}

// The codec closing, whole.
function closing(): Samples {
	return run_board_sound_voice.sound_samples(sound_of(CLOSE, 1))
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
