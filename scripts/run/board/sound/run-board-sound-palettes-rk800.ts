import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_theme_rk800_analysis } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-analysis'
import { run_board_theme_rk800_clues } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-clues'
import { run_board_theme_rk800_data } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-data'
import { run_board_theme_rk800_guide } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-guide'
import { run_board_theme_rk800_mode } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-mode'
import { run_board_theme_rk800_notice } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-notice'
import { run_board_theme_rk800_tables } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-tables'
import { run_board_sound_palettes_extra } from './run-board-sound-palettes-extra'
import { run_board_sound_palettes_rk800_bed } from './run-board-sound-palettes-rk800-bed'
import { run_board_sound_palettes_rk800_scan } from './run-board-sound-palettes-rk800-scan'
import { run_board_sound_palettes_rk800_tones } from './run-board-sound-palettes-rk800-tones'
import { run_board_sound_palettes_rk800_voice } from './run-board-sound-palettes-rk800-voice'
import { run_board_sound_palettes_rk800_wall } from './run-board-sound-palettes-rk800-wall'
import type { Cue, Palette } from './run-board-sound-score'
import type { Sound } from './run-board-sound-voice'

// The rk800 board's palette: the menus' sounds of `run-board-sound-palettes-rk800-voice.ts` for
// the OPENING and the ENDING, the investigation's own of `run-board-sound-palettes-rk800-scan.ts`
// for PROGRESS and ROW and the wall scene's of `run-board-sound-palettes-rk800-wall.ts` for NOTICE,
// laid on each event's own time line inside the one sound its slot of the palette holds
// (`run-board-sound-score.ts`), each part at its moment on the screen and its level; the cues and
// the beats are timed from the theme's own tables.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { TICK_MS, PEAK_TICKS, NOTICE_END } = run_board_theme_host_state
const { FINISH } = run_board_theme_rk800_analysis.parts
const { OPEN, MENU, SCAN_MODE, STAMP } = run_board_theme_rk800_data
const { ENTER, LOCK, RESULTS } = run_board_theme_rk800_tables
const { CLUE_LAND, MOMENTS, clue_times, fields_of, lead_ticks } = run_board_theme_rk800_clues
const { caption_tick } = run_board_theme_rk800_guide
const { EXIT } = run_board_theme_rk800_mode
const {
	ANALYSIS_COMPLETE,
	ANALYSIS_COMPLETE_HOPS,
	GAUGE_STEPS,
	MODE_ENTER,
	MODE_EXIT,
	PADLOCK_OPEN,
	RECON_EXIT,
	RECON_FOUND,
	RECON_FOUND_LOW,
	RECONSTRUCT_PROMPT,
	RETICLE_LAND,
	SCAN_ENTER,
	STAMP_TEXT,
} = run_board_sound_palettes_rk800_scan
const {
	CHIME_B,
	CHIME_C,
	CLICK,
	LOW_SWELL,
	PING,
	SCREEN_BOOM,
	TICK,
	UI_TWO,
	compound,
	menu_pad,
	partials,
	swell,
} = run_board_sound_palettes_rk800_voice
const {
	COLOUR,
	CRACKLE_BEFORE_MS,
	CRACKLE_GRAIN,
	CRASH_ONE,
	CRASH_TWO,
	FREEZE,
	LEAD,
	LEVEL: WALL_LEVEL,
	OBJECTIVE,
	SHATTER,
	STUTTER,
} = run_board_sound_palettes_rk800_wall
const { ACTS } = run_board_theme_rk800_notice

// A NOTICE on screen, as the score times it.
const NOTICE_MS = (PEAK_TICKS + NOTICE_END - 1) * TICK_MS

// The typing trill's letter: a quiet blip of the scanner's family; the opening's typed end: the
// glass tick over the ping.
const RK800_LETTER: Sound = { ...partials(20, 10, [646, 1], [861, 0.8]), peak: 0.1 }
const RK800_END = compound(0.09, [0, 0.8, TICK], [0, 1, PING])

// NOTICE's sounds are the wall scene's own in its order (`run-board-sound-palettes-rk800-wall.ts`),
// each at its moment of `ACTS` (`run-board-theme-rk800-notice.ts`), which the picture reads too.
// The shatter, the scene's loudest, is the track's peak; every other sound keeps its measured level
// under it. To the peak: the freeze's thud, the stutter, crash one and its crack, crash two with
// its lead-in and its crack, and the cracks' last five grains. The wall cutting in is silent, as in
// the scene; no bed, no blink sound and no close: the scene has no pulse or riser, and its held
// lines, where built, are cues of their own (`NOTICE_CUES`).
const NOTICE_PEAK = 0.22
const FREEZE_MS = 80

function at_tick(tick: number): number {
	return tick * TICK_MS
}

// Chosen: the freeze's thud beside the rest — its low band is not on the scale of the others.
const THUD = 0.6
const CALL = compound(
	NOTICE_PEAK * THUD,
	[FREEZE_MS, 1, FREEZE],
	[at_tick(ACTS.stutter), WALL_LEVEL.stutter / THUD, STUTTER],
	[at_tick(ACTS.crash_one), WALL_LEVEL.crack / THUD, CRASH_ONE],
	[at_tick(ACTS.lead), WALL_LEVEL.lead / THUD, LEAD],
	[at_tick(ACTS.crash_two), WALL_LEVEL.crack / THUD, CRASH_TWO],
	...CRACKLE_BEFORE_MS.map(
		(before) => [PEAK_TICKS * TICK_MS - before, WALL_LEVEL.crackle / THUD, CRACKLE_GRAIN] as const,
	),
)
const PEAK = compound(NOTICE_PEAK, [0, 1, SHATTER])
const SILENT: Sound = { peak: 0, layers: [] }

// After the peak: colour returning at its real distance from the shatter, and the objective's beep
// as the board stamps its objective.
const NOTICE_CUES: ReadonlyArray<Cue> = [
	// The scene's held low lines from the NOTICE's start to its end, as measured: judged a sound
	// effect, not a tune, by the user (2026-11-29), and kept unarranged.
	{ at_ms: 0, sound: run_board_sound_palettes_rk800_bed.bed(NOTICE_MS, NOTICE_PEAK) },
	{
		at_ms: at_tick(PEAK_TICKS + ACTS.colour),
		sound: { ...COLOUR, peak: NOTICE_PEAK * COLOUR.peak },
	},
	{
		at_ms: at_tick(PEAK_TICKS + ACTS.objective),
		sound: { ...OBJECTIVE, peak: NOTICE_PEAK * OBJECTIVE.peak },
	},
	// The scene's thin high tones, as measured, a layer of their own: judged a sound effect, not a
	// tune, by the user (2026-11-29), and kept unarranged.
	{ at_ms: 0, sound: run_board_sound_palettes_rk800_tones.tones(NOTICE_MS, NOTICE_PEAK) },
]

// PROGRESS's cues, the clue analysis action by action: scan enter as the line starts and the board
// eases into its analysis, the reticle landing once it has, the gauge's steps — step k as the bar
// reaches k of them — and the RECONSTRUCT prompt as its word starts typing, `FINISH.fade` ticks
// after the line (`run-board-theme-rk800-analysis.ts`). The typed end is analysis complete, ringing
// past the letters.
const LAND_MS = SCAN_MODE.ease_in * TICK_MS
const PROMPT_LAG_MS = FINISH.fade * TICK_MS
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

// ROW's beats, the investigation action by action as the panel shows it
// (`run-board-theme-rk800-recon.ts`), for as many clues as the row's own words give — the picture
// reads the same table (`run-board-theme-rk800-clues.ts`): for each clue the reticle landing, the
// gauge's steps over the gauge's fill, and analysis complete as its card appears; the RECONSTRUCT
// prompt as its word starts typing after the last; then, in the reconstruction, recon found as the
// first clue's marker turns blue (232.01 s) and the stamp's typing on the tick that clue's caption
// is first drawn (`run-board-theme-rk800-guide.ts` → `caption_tick`; the game's: 232.5 s, 361 s).
// The second clue's recon found opens `ROW_END`, as the lane has typed (368.85 s). The objective's
// menu before them is silent, as measured. The sounds are PROGRESS's own at PROGRESS's levels,
// which lie under ROW's top. The moments are shares of the lane's typing
// (`run-board-theme-rk800-scrub.ts` → `play_share`).

// The moment the lane's typing of `letters` has played `share`.
function play_ms(letters: number, share: number): number {
	const lead = lead_ticks(letters)

	return Math.round((lead + Math.max(0, letters - lead) * share) * TICK_MS)
}

// Analysis complete takes turns between its two measured takes from clue to clue, as the game
// varies it (332.57 s, then 337.02 s): the user's decision, 2026-11-29. A PROGRESS plays the first.
function complete_take(clue: number): Sound {
	return clue % 2 === 0 ? ANALYSIS_COMPLETE : ANALYSIS_COMPLETE_HOPS
}

// One clue's sounds, from the moment its analysis starts until it is read, ending on `complete`.
function clue_cues(from_ms: number, until_ms: number, complete: Sound): Array<Cue> {
	const land_ms = from_ms + (until_ms - from_ms) * CLUE_LAND
	const steps = GAUGE_STEPS.map((sound, index) => ({
		at_ms: Math.round(land_ms + ((until_ms - land_ms) * (index + 1)) / GAUGE_STEPS.length),
		sound,
	}))

	return [
		{ at_ms: Math.round(land_ms), sound: RETICLE_LAND },
		...steps,
		{ at_ms: until_ms, sound: complete },
	]
}

// How many clues the row's own words give.
function clues_in(text: string): number {
	return fields_of(text).length
}

function row_beats(letters: number, text: string): Array<Cue> {
	const times = [0, ...clue_times(clues_in(text))].map((share) => play_ms(letters, share))
	const clues = times
		.slice(1)
		.flatMap((until_ms, index) => clue_cues(times[index] ?? 0, until_ms, complete_take(index)))
	const found_ms = play_ms(letters, MOMENTS.first)
	// A row that gives no clue goes straight to the reconstruction, with no prompt.
	const prompt = { at_ms: (times.at(-1) ?? 0) + PROMPT_LAG_MS, sound: RECONSTRUCT_PROMPT }

	return [
		// Scan mode entered: its click and boom, from the camera's whip (video GHgSKxaCq1Q, 399.40 s). A
		// beat, not the row's start, so the end keeps its own time after the letters.
		{ at_ms: 0, sound: MODE_ENTER },
		...clues,
		...(clues.length > 0 ? [prompt] : []),
		{ at_ms: found_ms, sound: RECON_FOUND },
		{ at_ms: caption_tick(letters) * TICK_MS, sound: STAMP_TEXT },
		// Recon found's low end under its clicks, as measured: judged a sound effect by the user
		// (2026-11-29), and kept as it is.
		{ at_ms: found_ms, sound: RECON_FOUND_LOW },
	]
}

// ROW's end from the tick the lane has typed, in the game's order: recon found as the second
// clue's marker turns blue; the padlock opening as its shackle swings clear; recon exit ending as
// the reconstruction view closes; then scan mode left — its boom — over the ROW's last ticks
// (`run-board-theme-rk800-mode.ts` → `EXIT`). Each keeps its level.
const ROW_RING_MS = STAMP.tail * TICK_MS
const LEAVE_MS = (STAMP.tail - EXIT.ticks) * TICK_MS
const EXIT_MS = 420
const ROW_END = compound(
	MODE_EXIT.peak,
	[0, RECON_FOUND.peak / MODE_EXIT.peak, RECON_FOUND],
	[LOCK.open * TICK_MS, PADLOCK_OPEN.peak / MODE_EXIT.peak, PADLOCK_OPEN],
	[LEAVE_MS - EXIT_MS, RECON_EXIT.peak / MODE_EXIT.peak, RECON_EXIT],
	[LEAVE_MS, 1, MODE_EXIT],
	// Recon found's low end under the second clue's clicks, as measured: judged a sound effect by the
	// user (2026-11-29), and kept as it is.
	[0, RECON_FOUND_LOW.peak / MODE_EXIT.peak, RECON_FOUND_LOW],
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
	name: 'rk800',
	notice: {
		ms: NOTICE_MS,
		call: CALL,
		// No bed in this slot: the scene's held tones run under all of it, and what of them is built
		// is laid as cues over the whole NOTICE (`NOTICE_CUES`); the user judged those cues sound
		// effects, not a tune, kept as measured (2026-11-29).
		bed: { peak: 0, from_gain: 1 },
		peak: PEAK,
		close: SILENT,
		cues: NOTICE_CUES,
	},
	row: {
		// Scan mode entered is the first beat (`row_beats`).
		start: SILENT,
		// No bed while it types: its sounds fall on the screen's own beats.
		during: { peak: 0, from_gain: 1 },
		beats: row_beats,
		words_key: (text) => String(clues_in(text)),
		// No clue, and all three (a number, a state, a title): every beat sound, both analysis takes.
		texts: ['', 'IP 12 a lane'],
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
	// The OPENING's and the ENDING's bed, as it was while NOTICE shared it: a swelling hum under
	// soft thumps. Source unconfirmed — pending measurement on the menu's video.
	part_bed: {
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
}

const run_board_sound_palettes_rk800 = {
	RK800,
	RK800_VOICES: run_board_sound_palettes_extra.voices_of('rk800', RK800_LETTER, RK800_END),
}

export { run_board_sound_palettes_rk800 }
