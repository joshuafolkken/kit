import { run_board_sound_codec_measured } from './run-board-sound-codec-measured'
import { run_board_sound_codec_msx } from './run-board-sound-codec-msx'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// The codec theme's voice, rebuilt from the user's clips (`run-board-sound-codec-*.ts`): a letter
// types as the MSX Metal Gear's tick (E-9T5MpXftg 18.318 s, the user's pick for a ROW's typing; a
// theme types with one voice, so every part types with it). It has no typed end: its opening types no
// letters, and its whine follows the static (the user, 2026-12-08).

const { sound_of } = run_board_sound_codec_measured
const { TICK } = run_board_sound_codec_msx
const TYPING_PEAK = 0.14
// A tick every second letter: one each letter ran into a continuous noise (the user, 2026-12-08). The
// clip ticks about 15 a second, between a letter's pace and every second letter's; a tick dies before
// the next letter, so every second letter keeps the ticks apart.
const TICK_EVERY = 2

// The tick a letter: the clip's tick, measured from its onset.
function tick(): Samples {
	return run_board_sound_voice.sound_samples(sound_of(TICK, 1))
}

function typing_wav(letter_ms: number, directory?: string): string | undefined {
	const voice = { name: 'codec-typing', peak: TYPING_PEAK, part: tick, every: TICK_EVERY }

	return run_board_sound_shape.typing_wav(voice, letter_ms, directory)
}

const run_board_sound_codec = { tick, typing_wav }

export { run_board_sound_codec }
