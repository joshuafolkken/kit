import type { Palette } from './run-board-sound-score'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// The sounds a ROW or a PROGRESS places whatever its length — the row's start and end, its beats',
// the PROGRESS's cues and its typed end — synthesized into memory as a theme is first shown
// (`run-board-live-sound.ts` → `warm`), so a length the board meets later renders only what depends
// on it. Each sound's samples are kept once per process (`run-board-sound-voice.ts` →
// `sound_samples`); nothing is written. A cue sound built afresh per length (wopr's spin tick, as
// long as the row) is computed here once and forgotten, as it would be at any length.

// A length long enough that every beat and cue a palette lays out falls within it.
const PRIMED_LETTERS = 40

// The cue sounds a ROW's beats place, over each of the palette's sample texts (`Palette.row.texts`):
// the beats of a palette laid out by the row's own words differ by them.
function beat_sounds(row: Palette['row']): Array<Sound> {
	const texts = row.texts ?? ['']

	return texts.flatMap((text) => (row.beats?.(PRIMED_LETTERS, text) ?? []).map((cue) => cue.sound))
}

function length_free_sounds(palette: Palette): Array<Sound> {
	const { row, progress_end, progress_cues } = palette
	const cues = progress_cues?.(PRIMED_LETTERS) ?? []

	return [
		row.start,
		row.end,
		...beat_sounds(row),
		...cues.map((cue) => cue.sound),
		progress_end ?? row.end,
	]
}

// Every length-free sound of `palette` synthesized into memory.
function prime(palette: Palette): void {
	for (const sound of length_free_sounds(palette)) run_board_sound_voice.kept(sound)
}

const run_board_sound_prime = { PRIMED_LETTERS, length_free_sounds, prime }

export { run_board_sound_prime }
