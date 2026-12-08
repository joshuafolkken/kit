import { run_board_sound_click } from './run-board-sound-click'
import { run_board_sound_wav } from './run-board-sound-wav'

// The matrix key click's typing WAV, written once under the sounds directory: the file-writing half of
// `run-board-sound-click.ts`, kept apart so the click's samples carry no I/O.

const NAME = 'click'
const { SAMPLE_RATE, typing_samples } = run_board_sound_click

// The typing WAV's path at the theme's letter pace; `undefined` when it cannot be written.
function typing_wav(letter_ms: number, directory?: string): string | undefined {
	return run_board_sound_wav.resolved_samples(
		{
			name: NAME,
			key: String(letter_ms),
			sample_rate: SAMPLE_RATE,
			render: () => typing_samples(letter_ms),
		},
		directory,
	)
}

const run_board_sound_click_wav = { typing_wav }

export { run_board_sound_click_wav }
