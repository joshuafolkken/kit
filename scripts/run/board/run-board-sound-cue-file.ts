import { run_board_sound_cues, type CueName } from './run-board-sound-cues'
import { run_board_sound_wav } from './run-board-sound-wav'

// A cue's sound in the store (`run-board-sound-wav.ts`), named by its notes, made only by a preparer:
// each one it starts makes every cue the store lacks before its first job
// (`run-board-sound-prepare-loop.ts`), and a board only reads a cue — one not stored yet is none.

const { CUES } = run_board_sound_cues

// Every cue the store lacks made and written.
function made(): void {
	for (const [name, { notes }] of Object.entries(CUES)) run_board_sound_wav.cached_wav(name, notes)
}

// A cue's stored sound in `scope` (the store's own where omitted), read and never made; none where the
// store does not hold it.
function stored(name: CueName, scope?: string): string | undefined {
	return run_board_sound_wav.held(() =>
		run_board_sound_wav.cached_wav(name, CUES[name].notes, scope),
	).value
}

const run_board_sound_cue_file = { made, stored }

export { run_board_sound_cue_file }
