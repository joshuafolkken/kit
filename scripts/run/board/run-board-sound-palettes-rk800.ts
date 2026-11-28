import { run_board_sound_palettes_extra } from './run-board-sound-palettes-extra'
import { run_board_sound_palettes_rk800_scan } from './run-board-sound-palettes-rk800-scan'
import { run_board_sound_palettes_rk800_voice } from './run-board-sound-palettes-rk800-voice'
import { run_board_sound_score, type Cue, type Palette } from './run-board-sound-score'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_mode } from './run-board-theme-rk800-mode'
import { run_board_theme_rk800_tables } from './run-board-theme-rk800-tables'

// The rk800 board's palette: the sounds of `run-board-sound-palettes-rk800-voice.ts` — a glass
// tick and ping, three chimes, a low body, hums and swells, the wall's thud, crunch and shatter, a
// UI sound — and the investigation's own of `run-board-sound-palettes-rk800-scan.ts` for PROGRESS
// and ROW, laid on each event's own time line inside the one sound its slot of the palette holds
// (`run-board-sound-score.ts`), each part at its moment on the screen and its level; the cues and
// the beats are timed from the theme's own tables.

const { scaled } = run_board_sound_score
const { sound_samples } = run_board_sound_voice

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { TICK_MS, PEAK_TICKS, NOTICE_END } = run_board_theme_host_state
const { OPEN, MENU, SCAN_MODE, STAMP, TIMELINE, WALL } = run_board_theme_rk800_data
const { CARD_AT, ENTER, LOCK, RESULTS } = run_board_theme_rk800_tables
const { EXIT, VIEW } = run_board_theme_rk800_mode
const {
	ANALYSIS_COMPLETE,
	GAUGE_STEPS,
	MODE_ENTER,
	MODE_EXIT,
	PADLOCK_OPEN,
	RECON_EXIT,
	RECON_FOUND,
	RECONSTRUCT_PROMPT,
	RETICLE_LAND,
	SCAN_ENTER,
	STAMP_TEXT,
} = run_board_sound_palettes_rk800_scan
const {
	BOOM,
	BURST,
	CHIME_A,
	CHIME_B,
	CHIME_C,
	CLICK,
	CRUNCH,
	HIT,
	INSTABILITY_DOWN,
	INSTABILITY_UP,
	LOW_SWELL,
	PING,
	SCREEN_BOOM,
	SPARKLE,
	TICK,
	UI_TWO,
	compound,
	menu_pad,
	partials,
	swell,
} = run_board_sound_palettes_rk800_voice

// A NOTICE on screen and the afterglow from its peak to its end, as the score times them.
const NOTICE_MS = (PEAK_TICKS + NOTICE_END - 1) * TICK_MS
const AFTERGLOW_MS = NOTICE_MS - PEAK_TICKS * TICK_MS
// The wall starts this long into a NOTICE: an act changes, and the instability rises.
const WALL_MS = WALL.from * TICK_MS

// The typing trill's letter: a quiet blip of the scanner's family; the opening's typed end: the
// glass tick over the ping.
const RK800_LETTER: Sound = { ...partials(20, 10, [646, 1], [861, 0.8]), peak: 0.1 }
const RK800_END = compound(0.09, [0, 0.8, TICK], [0, 1, PING])

// NOTICE's call, the whole of its four seconds to the peak: the cursor moving to its second choice
// and the pulse on it; as the wall starts — the act changes — the screen's boom and the instability
// rising, as `∧ SOFTWARE INSTABILITY` shows; the wall's eight hits at their ticks
// (`run-board-theme-rk800-data.ts` → `HITS`, a board tick each from the wall's start) — a triple
// tap, a single, four quickening, the last two with the crunch — then nothing until the peak.
const CALL = compound(
	0.16,
	[500, 0.25, CLICK],
	[800, 0.5, PING],
	[WALL_MS, 0.6, SCREEN_BOOM],
	[WALL_MS, 1, INSTABILITY_UP],
	[1100, 0.45, HIT],
	[1250, 0.45, HIT],
	[1400, 0.5, HIT],
	[1700, 0.55, HIT],
	[2000, 0.55, HIT],
	[2200, 0.55, HIT],
	[2350, 0.6, HIT],
	[2350, 0.45, CRUNCH],
	[2450, 0.6, HIT],
	[2450, 0.45, CRUNCH],
)

// The peak: the shatter — a bright burst, the boom and its sparkle — the chime as the probability
// flips two ticks on, and the screen's boom just after the shatter as the act changes.
const PEAK = compound(
	0.22,
	[0, 1, BURST],
	[30, 0.9, BOOM],
	[30, 0.25, SPARKLE],
	[100, 0.45, CHIME_A],
	[150, 0.5, SCREEN_BOOM],
)

// The close: the instability falling at its measured spacing, quiet, ending as the NOTICE ends — so
// starting `NOTE.fall_lead` ticks before, as `∨ SOFTWARE INSTABILITY` shows.
const CLOSE = compound(0.08, [0, 1, INSTABILITY_DOWN])

// The afterglow's bed from the peak: the menu pad, very quiet, under the blinks to the NOTICE's end.
function afterglow(): Array<number> {
	return scaled(sound_samples(menu_pad(AFTERGLOW_MS)), 0.02)
}

// PROGRESS's cues, the clue analysis action by action: scan enter as the line starts and the board
// eases into its analysis, the reticle landing once it has, the gauge's steps — step k as the bar
// reaches k of them — and the RECONSTRUCT prompt as its word starts typing, `FINISH.fade` ticks
// after the line (`run-board-theme-rk800-analysis.ts`). The typed end is analysis complete, ringing
// past the letters.
const LAND_MS = SCAN_MODE.ease_in * TICK_MS
const PROMPT_LAG_MS = 4 * TICK_MS
const PROGRESS_RING_MS = 1000

function progress_cues(letters: number): Array<Cue> {
	const typing_ms = Math.max(1, letters) * TICK_MS
	const steps = GAUGE_STEPS.map((sound, index) => ({
		at_ms: Math.round((typing_ms * (index + 1)) / GAUGE_STEPS.length),
		sound,
	}))

	return [
		{ at_ms: 0, sound: SCAN_ENTER },
		{ at_ms: LAND_MS, sound: RETICLE_LAND },
		...steps,
		{ at_ms: typing_ms + PROMPT_LAG_MS, sound: RECONSTRUCT_PROMPT },
	]
}

// ROW's beats, the reconstruction action by action: the stamped fact's sound as it wipes in, and
// recon found as the timeline's head passes each tick a clue card hangs from; a plain tick passed
// is silent, as in the source. The head plays from the rewind's end to the last letter
// (`run-board-theme-rk800-scrub.ts` → `play_share`), the ticks even along its track.
const TICK_PLACES = TIMELINE.ticks + 1
const CARD_TICKS = Object.values(CARD_AT).map((place) => Math.round(place * TICK_PLACES))

function row_beats(letters: number): Array<Cue> {
	const played = Math.max(0, letters - STAMP.rewind)
	const cards = CARD_TICKS.map((tick) => ({
		at_ms: Math.round((STAMP.rewind + (played * tick) / TICK_PLACES) * TICK_MS),
		sound: RECON_FOUND,
	}))

	return [{ at_ms: VIEW.from * TICK_MS, sound: STAMP_TEXT }, ...cards]
}

// ROW's end from the tick the lane has typed, in the game's order: the padlock opening as its
// shackle swings clear; recon exit ending as the reconstruction view closes; then scan mode left —
// its boom — over the ROW's last ticks (`run-board-theme-rk800-mode.ts` → `EXIT`). Each keeps its
// level.
const ROW_RING_MS = STAMP.tail * TICK_MS
const LEAVE_MS = (STAMP.tail - EXIT.ticks) * TICK_MS
const EXIT_MS = 420
const ROW_END = compound(
	MODE_EXIT.peak,
	[LOCK.open * TICK_MS, PADLOCK_OPEN.peak / MODE_EXIT.peak, PADLOCK_OPEN],
	[LEAVE_MS - EXIT_MS, RECON_EXIT.peak / MODE_EXIT.peak, RECON_EXIT],
	[LEAVE_MS, 1, MODE_EXIT],
)

// The OPENING's moments (`run-board-theme-rk800-opening.ts`): the menu's ice, its first bar, the
// cursor plate, the menu sliding away, the chapter card and the light bars lifting.
const MENU_MS = OPEN.menu_from * TICK_MS
const BARS_MS = (OPEN.menu_from + OPEN.ice_ticks) * TICK_MS
const BAR_STEP_MS = ENTER.step * TICK_MS
const PLATE_MS =
	BARS_MS + MENU.words.length * BAR_STEP_MS + (ENTER.pause + ENTER.fade * 2) * TICK_MS
const CHAPTER_MS = OPEN.chapter_from * TICK_MS
const CARD_MS = (OPEN.chapter_from + OPEN.slide) * TICK_MS
const REVEAL_MS = OPEN.reveal_from * TICK_MS
const CHANGE = compound(0.07, [0, 1, SCREEN_BOOM])
const BAR_CLICK = compound(0.05, [0, 1, CLICK])

// The OPENING's cues: a quiet hum under the date card; the boom at each screen change; the menu pad,
// very quiet, under the menu; a low click as each menu bar enters; the ping as the cursor plate
// arrives; chime B on the chapter card. The swell as the board appears is `appear`.
const OPENING_CUES: ReadonlyArray<Cue> = [
	{ at_ms: 0, sound: compound(0.03, [0, 1, swell(MENU_MS, [215, 1])]) },
	...[MENU_MS, CHAPTER_MS, REVEAL_MS].map((at_ms) => ({ at_ms, sound: CHANGE })),
	{ at_ms: MENU_MS, sound: compound(0.02, [0, 1, menu_pad(CHAPTER_MS - MENU_MS)]) },
	...MENU.words.map((_, index) => ({ at_ms: BARS_MS + index * BAR_STEP_MS, sound: BAR_CLICK })),
	{ at_ms: PLATE_MS, sound: compound(0.08, [0, 1, PING]) },
	{ at_ms: CARD_MS, sound: compound(0.08, [0, 1, CHIME_B]) },
]

// The ENDING's cues: the low swell as its bed, and UI sound two as the numbers come in.
const ENDING_CUES: ReadonlyArray<Cue> = [
	{ at_ms: 0, sound: compound(0.06, [0, 1, LOW_SWELL]) },
	{ at_ms: RESULTS.first_from * TICK_MS, sound: compound(0.07, [0, 1, UI_TWO]) },
]

const RK800: Palette = {
	name: 'deviant',
	notice: {
		ms: NOTICE_MS,
		after_peak: afterglow,
		call: CALL,
		// The swelling hum, rising to the peak, under soft thumps that quicken and rise.
		bed: {
			peak: 0.08,
			from_gain: 0.5,
			drone: { wave: 'sine', hz: 151, to_hz: 215 },
			pulse: {
				wave: 'sine',
				hz: 86,
				to_hz: 108,
				ms: 180,
				every_ms: 2000,
				to_every_ms: 700,
				jitter: 0.2,
			},
		},
		peak: PEAK,
		blink: compound(0.14, [0, 1, PING]),
		close: CLOSE,
	},
	row: {
		// Scan mode entered: its click and boom, from the camera's whip (video GHgSKxaCq1Q, 399.40 s).
		start: MODE_ENTER,
		// No bed while it types: its sounds fall on the screen's own beats.
		during: { peak: 0, from_gain: 1 },
		beats: row_beats,
		end: ROW_END,
		ring_ms: ROW_RING_MS,
	},
	progress_end: ANALYSIS_COMPLETE,
	progress_cues,
	progress_ring_ms: PROGRESS_RING_MS,
	// The analysis has no per-letter blip: the gauge's steps are its sound (video JASyd9kQqnM, 217 s).
	progress_untrilled: true,
	appear: compound(0.1, [0, 1, swell(2200, [237, 1], [323, 0.7])]),
	vanish: compound(0.1, [0, 1, CHIME_C]),
	opening_cues: OPENING_CUES,
	ending_cues: ENDING_CUES,
}

const run_board_sound_palettes_rk800 = {
	RK800,
	RK800_VOICES: run_board_sound_palettes_extra.voices_of('deviant', RK800_LETTER, RK800_END),
}

export { run_board_sound_palettes_rk800 }
