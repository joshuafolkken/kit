import { run_board_sound_palettes_extra } from './run-board-sound-palettes-extra'
import type { Cue, Palette } from './run-board-sound-score'
import { run_board_sound_skynet_ending_cues } from './run-board-sound-skynet-ending-cues'
import { run_board_sound_skynet_film } from './run-board-sound-skynet-film'
import { run_board_sound_skynet_hud } from './run-board-sound-skynet-hud'
import { run_board_sound_skynet_notice } from './run-board-sound-skynet-notice'
import { run_board_sound_skynet_opening } from './run-board-sound-skynet-opening'
import { run_board_sound_skynet_row } from './run-board-sound-skynet-row'
import type { Sound } from './run-board-sound-voice'
import { run_board_theme_host_state } from './run-board-theme-host-state'

// The skynet board's palette, every sound from the Terminator films' measured sounds
// (`run-board-sound-skynet-film.ts`, `-skynet-hud.ts`, `-skynet-notice.ts`), each laid on its event's
// own time line. The provisional palette (`run-board-sound-palettes-more.ts` → `SKYNET_PROVISIONAL`)
// and its voices (`run-board-sound-skynet.ts`) are kept whole, unread here, so the user may go back.

const { LETTER, TYPED_END } = run_board_sound_skynet_film
const { OPENING_CUES } = run_board_sound_skynet_opening
// The film's shutdown on its own time table; with the shared tube's ending (the revert in
// `run-board-theme-skynet.ts`) its own: `run_board_sound_skynet_ending.TUBE_ENDING_CUES`.
const { ENDING_CUES } = run_board_sound_skynet_ending_cues
const { RING_MS, ROW_DURING, ROW_END, ROW_START, ROW_VISION, row_beats } =
	run_board_sound_skynet_row
const { BED_PEAK, CALL, CLOSE, PEAK, VISION_PEAK, blink_cues, cursor_cues } =
	run_board_sound_skynet_notice
const { vision_cues } = run_board_sound_skynet_hud
const { TICK_MS, PEAK_TICKS, NOTICE_END } = run_board_theme_host_state
const SILENT: Sound = { peak: 0, layers: [] }
// The NOTICE on screen, as `run-board-sound-score.ts` lays its track: the vision's tone runs to it.
const NOTICE_MS = (PEAK_TICKS + NOTICE_END - 1) * TICK_MS

// A ROW's beats: its blips, and the vision's tone under it to the end of its ring, at its level in the
// ROW's scene.
function row_cues(letters: number): Array<Cue> {
	return [...row_beats(), ...vision_cues(letters * TICK_MS + RING_MS, undefined, ROW_VISION)]
}

const SKYNET: Palette = {
	name: 'skynet',
	notice: {
		call: CALL,
		// The Terminator's HUD tones, held under the NOTICE from its call to its close, at the motel's
		// balance (`run-board-sound-skynet-notice.ts`).
		bed: { peak: BED_PEAK, from_gain: 0.5, own: run_board_sound_skynet_hud.bed },
		peak: PEAK,
		close: CLOSE,
		cues: [...cursor_cues(), ...blink_cues(), ...vision_cues(NOTICE_MS, undefined, VISION_PEAK)],
	},
	progress_end: TYPED_END,
	// The bar scene's listing racing as T2's vision reads it: the vision's tone under the typing, at its
	// level there beside the tick (`run-board-sound-skynet-hud.ts` → `VISION_LEVEL`).
	progress_cues: (letters) => vision_cues(letters * TICK_MS),
	row: {
		start: ROW_START,
		// The steady tone on through the typing; its blips fall on the row's beats.
		during: ROW_DURING,
		beats: row_cues,
		end: ROW_END,
		ring_ms: RING_MS,
	},
	// The nine beeps belong to the opening's sequence (`OPENING_CUES`); the film's cut back to the
	// board has no sound, so an opening a key skipped closes silent.
	appear: SILENT,
	// The shutdown is the screen going, on the collapse (`ENDING_CUES`); nothing sounds past it.
	vanish: SILENT,
	// On either version of the reboot: both keep the film's timeline.
	opening_cues: OPENING_CUES,
	ending_cues: ENDING_CUES,
	// The films' switching on and off has no bed under it.
	part_bed: { peak: 0, from_gain: 1 },
}

const run_board_sound_palettes_skynet = {
	SKYNET,
	SKYNET_VOICES: run_board_sound_palettes_extra.voices_of('skynet', LETTER, TYPED_END),
}

export { run_board_sound_palettes_skynet }
