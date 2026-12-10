import { run_board_sound_codec_psg, type Chip } from './run-board-sound-codec-psg'
import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// The codec theme's voice, rebuilt from the user's clips (`run-board-sound-codec-*.ts`): a letter
// types as the MSX Metal Gear's tick (E-9T5MpXftg 18.318 s, the user's pick for a ROW's typing; a
// theme types with one voice, so every part types with it). It has no typed end: its opening types no
// letters, and its whine follows the static (the user, 2026-12-08).

const { FOURTH_VARIANT, SECOND_VARIANT, THIRD_VARIANT } = run_board_sound_codec_variant
const TYPING_PEAK = 0.14
// A tick every second letter: one each letter ran into a continuous noise (the user, 2026-12-08). The
// clip ticks about 15 a second, between a letter's pace and every second letter's; a tick dies before
// the next letter, so every second letter keeps the ticks apart.
const TICK_EVERY = 2

// The tick `chip` plays on the MSX's PSG (`run-board-sound-codec-psg.ts`).
function tick_of(chip: Chip): Samples {
	return run_board_sound_voice.sound_samples(run_board_sound_codec_psg.sound_of(chip, 1))
}

// The tick a letter: the clip's tick on the PSG, decided, the user approved by ear 2026-12-09.
function tick(): Samples {
	return tick_of(run_board_sound_codec_psg.TICK_CHIP)
}

// SOUND 3's tick, the experiment's (`run-board-sound-codec-psg.ts` → `TICK_EXPERIMENT_CHIP`).
function experiment_tick(): Samples {
	return tick_of(run_board_sound_codec_psg.TICK_EXPERIMENT_CHIP)
}

const FIRST_VOICE = { name: 'codec-typing', peak: TYPING_PEAK, part: tick, every: TICK_EVERY }
// The candidates' typing (`run-board-sound-palettes-codec.ts` → `CODEC_VARIANTS`): SOUND 1's tick, its
// WAV of its own; SOUND 2 and 4 type alike, the typing not on the SPU; SOUND 3 types the experiment's
// tick, its WAV of its own.
const CANDIDATE_VOICE = { ...FIRST_VOICE, name: 'codec-2-typing' }
const EXPERIMENT_VOICE = { ...FIRST_VOICE, name: 'codec-3-typing', part: experiment_tick }
const VOICES: Readonly<Record<string, typeof FIRST_VOICE>> = {
	[SECOND_VARIANT]: CANDIDATE_VOICE,
	[THIRD_VARIANT]: EXPERIMENT_VOICE,
	[FOURTH_VARIANT]: CANDIDATE_VOICE,
}

// The typing in the sound variant in force.
function typing_wav(letter_ms: number, directory?: string): string | undefined {
	const voice = VOICES[run_board_sound_codec_variant.variant()] ?? FIRST_VOICE

	return run_board_sound_shape.typing_wav(voice, letter_ms, directory)
}

// One tick of sound variant `name`'s typing alone, at the level it types at (the sound demo's TICK).
function tick_sound(name: string): Sound {
	const voice = VOICES[name] ?? FIRST_VOICE

	return { peak: voice.peak, layers: [[{ samples: voice.part }]] }
}

const run_board_sound_codec = { tick, tick_sound, typing_wav }

export { run_board_sound_codec }
