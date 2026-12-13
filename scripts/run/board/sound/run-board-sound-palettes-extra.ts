import { run_board_sound_shape_wav } from './run-board-sound-shape-wav'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// A board's letter and typed end are sounds of its palette, written out as its typing loop and typed-end
// WAVs by `voices_of`, which the boards' palettes share (rk800's `run-board-sound-palettes-rk800.ts`,
// skynet's `run-board-sound-palettes-skynet.ts`; an add-on ships its own).

const { sound_samples } = run_board_sound_voice

// The WAVs a theme's row in `THEME_DEFS` reads: its typing loop and its typed end.
interface Voices {
	typing_wav: (letter_ms: number, directory?: string) => string | undefined
	typed_wav: (directory?: string) => string | undefined
}

// A board's voices from two of its sounds: `letter` once a letter, `end` once a line types through.
function voices_of(name: string, letter: Sound, end: Sound): Voices {
	return {
		typing_wav: (letter_ms, directory) => {
			const voice = {
				name: `${name}-typing`,
				peak: letter.peak,
				part: () => sound_samples(letter),
			}

			return run_board_sound_shape_wav.typing_wav(voice, letter_ms, directory)
		},
		typed_wav: (directory) =>
			run_board_sound_shape_wav.voice_wav(
				{ name: `${name}-typed`, key: '', peak: end.peak, render: () => sound_samples(end) },
				directory,
			),
	}
}

const run_board_sound_palettes_extra = { voices_of }

export { run_board_sound_palettes_extra }
