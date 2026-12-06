import { run_board_sound_palettes_extra } from './run-board-sound-palettes-extra'
import { run_board_sound_palettes_more } from './run-board-sound-palettes-more'
import type { Palette } from './run-board-sound-score'
import { run_board_sound_skynet } from './run-board-sound-skynet'
import { run_board_sound_skynet_film } from './run-board-sound-skynet-film'
import { run_board_sound_skynet_hud } from './run-board-sound-skynet-hud'
import type { Sound } from './run-board-sound-voice'

// The skynet board's palette from the Terminator films' measured sounds
// (`run-board-sound-skynet-film.ts`, `run-board-sound-skynet-hud.ts`), each laid on its event's own
// time line. What no measurement covers keeps the provisional palette's sound
// (`run-board-sound-palettes-more.ts` → `SKYNET_PROVISIONAL`, kept whole so the user may go back): the
// NOTICE's call, peak, blink and close, and PROGRESS's typed end.

const { SKYNET_PROVISIONAL } = run_board_sound_palettes_more
const { BEEPS, ENDING_CUES, LETTER, OPENING_CUES, RING_MS, ROW_END, ROW_PEAK, ROW_START } =
	run_board_sound_skynet_film
const { TONE_LEVEL, row_beats, row_tone } = run_board_sound_skynet_film
const SILENT: Sound = { peak: 0, layers: [] }
// The provisional typed end: the low buzz as a line ends.
const TYPED_END: Sound = { peak: 0.15, layers: [[{ samples: run_board_sound_skynet.buzz }]] }

const SKYNET: Palette = {
	...SKYNET_PROVISIONAL,
	notice: {
		...SKYNET_PROVISIONAL.notice,
		// The Terminator's HUD tones, held under the NOTICE from its call to its close.
		bed: { peak: 0.08, from_gain: 0.5, own: run_board_sound_skynet_hud.bed },
	},
	row: {
		start: ROW_START,
		// The steady tone on through the typing; its clicks and chirps fall on the row's beats.
		during: { peak: ROW_PEAK * TONE_LEVEL, from_gain: 1, own: row_tone },
		beats: row_beats,
		end: ROW_END,
		ring_ms: RING_MS,
	},
	appear: BEEPS,
	// The glide is the screen going, on the collapse (`ENDING_CUES`); nothing sounds past it.
	vanish: SILENT,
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
