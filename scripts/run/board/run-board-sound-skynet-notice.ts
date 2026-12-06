import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Tone } from './run-board-sound-shape'
import { run_board_sound_skynet_film } from './run-board-sound-skynet-film'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import { run_board_theme_skynet_threat } from './run-board-theme-skynet-threat'

// The skynet theme's NOTICE one-shots from the Terminator films (the bed: `run-board-sound-skynet-hud.ts`):
// its call, its peak, a burst on each move of the POSSIBLE RESPONSE cursor, the
// choice's tone as the cursor settles, and its close. Pitches, lengths and spacings as measured, each
// beside its source (video id and second); levels by the board's loudness, kept in their measured
// order within a sound. Each sound plays on the board's moment for its film action, or names why it
// suits another (`.claude/skills/board-theme/theme-sound.md` → "The original's sound").

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { TICK_MS, PEAK_TICKS, NOTICE_END, TRACE_EVERY } = run_board_theme_host_state
const { beep, rest } = run_board_sound_voice
const { cursor_of } = run_board_theme_skynet_threat
const { FIRST_BURST, reboot_burst } = run_board_sound_skynet_film

// A pure tone at `level` of its sound's loudest part.
function toned(level: number, spec: Tone): Segment {
	return { samples: () => run_board_sound_shape.tone(spec).map((value) => value * level) }
}

// Call, the screen flashing as the red vision takes over — the films' own sound for the vision
// switching on, from another scene: T2's reboot, the first noise burst as the picture comes on
// (video D8kezWRetKA, 7.00 s, measured full-band): `FIRST_BURST` in the reboot's combed band
// (`REBOOT_BAND`), as the OPENING plays it as its own first burst. Not the bar scene's stacked tones (XPtVZ69lomk 67.15 s, its score) nor the police station's
// cut (VrsspTTpApI 105.24 s: a 240 Hz thump and 600 / 1120 Hz tones under 1.2 kHz, not the HUD's).
const CALL: Sound = reboot_burst(FIRST_BURST, 9020, 0.16)

// Peak, the crosshair closing on the notice: the film has no lock sound; this one is the film's own
// for the same meaning, kept for it — T2's Galleria, the pulse train while IDENT POSITIVE and then
// TARGET ACQUIRED show (video bhL8WlDHKaY, 21.36-22.76 s, re-measured on the 2097 Hz line): pure
// ~2.1 kHz pulses at their measured length and period, all ten of them — the tenth cut short as the
// shot ends — their second harmonic ~13.5 dB under each. The ~0.5-0.75 kHz band under them runs on
// before and after the pulses at the same level — the scene's score — and is not built. The film's
// pulses carry the text's flicker, so the first blink, under them, plays none of its own (`BLINK`).
const PULSE_MS = 124
const PULSE_GAP_MS = 144 - PULSE_MS
const PULSE_LENGTHS = [...Array.from({ length: 9 }, () => PULSE_MS), 100]
const LINE_LEVEL = 0.21

function pulses(hz: number, level: number): Array<Segment> {
	return PULSE_LENGTHS.flatMap((ms, index) => [
		...(index === 0 ? [] : [rest(PULSE_GAP_MS)]),
		toned(level, { hz, ms, wave: 'sine' }),
	])
}

const PEAK: Sound = { peak: 0.22, layers: [pulses(2097, 1), pulses(4194, LINE_LEVEL)] }

// A blink the pulse train does not cover — the board's second and third, as the train has stopped:
// one pulse of the same train, its second harmonic beside it, at the train's level, as the film's ten
// pulses are level to ~1.5 dB. The first blink falls under the train and adds none.
const BLINK: Sound = {
	peak: 0.22,
	layers: [
		[toned(1, { hz: 2097, ms: PULSE_MS, wave: 'sine' })],
		[toned(LINE_LEVEL, { hz: 4194, ms: PULSE_MS, wave: 'sine' })],
	],
}
const BLINK_EVERY_MS = TRACE_EVERY * TICK_MS
const UNCOVERED_BLINKS = [1, 2]

function blink_cues(): Array<Cue> {
	return UNCOVERED_BLINKS.map((index) => ({
		at_ms: PEAK_TICKS * TICK_MS + BLINK_EVERY_MS * index,
		sound: BLINK,
	}))
}

// The motel's levels (zqNUtAar0s4 37.19-39.45 s, band RMS per element: a burst's loudest frame, a
// held tone's mean), each beside its loudest, the cursor's bursts (`BURST_PEAK`): the choice's bursts
// 3.9 dB under them, the HUD's stepped tones (the bed, held after the peak) 26.5 dB and the vision's
// tone 25.6 dB under. The bed's rise ends at the peak 4.4 dB over its hold, as the tones-only shot
// before (34.8-37.1 s) has the stepped tones 3.1 dB over the vision's tone. The cursor's bursts sit
// under the call, low enough that one over the peak's train stays under the track's limit.
const BURST_PEAK = 0.08
const CHOSEN_PEAK = BURST_PEAK * 0.64
const BED_PEAK = BURST_PEAK * 0.24
const VISION_PEAK = BURST_PEAK * 0.068

// The choice made — The Terminator's motel, as the chosen response is written large (video
// zqNUtAar0s4, 38.5-39.45 s, re-measured): not a held tone but a run of short ~1.16 kHz bursts, each
// at its read start and length (beating with the scene's steady ~1.12 kHz hum blurs their edges),
// on to the vision's cut; played as the cursor settles on its line.
const CHOSEN_BURSTS: ReadonlyArray<readonly [at_ms: number, ms: number]> = [
	[0, 30],
	[90, 15],
	[175, 25],
	[250, 30],
	[330, 35],
	[405, 45],
	[575, 40],
	[660, 35],
	[745, 40],
	[850, 20],
	[915, 40],
]

function chosen_run(): Array<Segment> {
	return CHOSEN_BURSTS.flatMap(([at_ms, ms], index) => {
		const [before = 0, before_ms = 0] = CHOSEN_BURSTS[index - 1] ?? []

		return [rest(index === 0 ? 0 : at_ms - before - before_ms), beep(1163, ms, 'sine')]
	})
}

const CHOSEN: Sound = { peak: CHOSEN_PEAK, layers: [chosen_run()] }

// Close — the film's vision just cuts, with no sound of its own; the readout finishing elsewhere in
// the films sounds as T2's MATCH (`TYPED_END`, video XPtVZ69lomk 127.64 s), taken as it is for the
// threat screen's readout closing, at the close's level.
const CLOSE: Sound = { peak: 0.12, layers: run_board_sound_skynet_film.TYPED_END.layers }

// The same scene, as the highlight bar jumps down the list (video zqNUtAar0s4, 37.19-38.11 s,
// re-measured full-band): six pure bursts ~0.17 s apart, ~1.14-1.18 kHz over the scene's steady
// ~1.12 / ~1.33 kHz hum (not built), each at its read pitch and length; one burst on each move of the
// POSSIBLE RESPONSE cursor, in the film's order, at `BURST_PEAK`.
const BURSTS: ReadonlyArray<readonly [hz: number, ms: number]> = [
	[1168, 82],
	[1152, 80],
	[1138, 62],
	[1143, 76],
	[1160, 78],
	[1175, 68],
]

// The NOTICE's ticks since its peak's typing finished, at which the cursor lands on a new line
// (`run-board-theme-skynet-threat.ts` → `cursor_of`, which the picture draws by).
function cursor_moves(): Array<number> {
	const ages = Array.from({ length: NOTICE_END }, (_, age) => age)

	return ages.filter((age) => cursor_of(age) >= 0 && cursor_of(age) !== cursor_of(age - 1))
}

// The NOTICE's time at the cursor's age `age`: its age 0 is the peak's last typing tick.
function at_age(age: number): number {
	return (PEAK_TICKS - 1 + age) * TICK_MS
}

// A burst on each cursor move, then the choice's tone as the cursor settles: one cursor step after
// its last move, where its line starts to blink.
function cursor_cues(): Array<Cue> {
	const moves = cursor_moves()
	const bursts = moves.map((age, index) => {
		const [hz, ms] = BURSTS[index % BURSTS.length] ?? [0, 0]

		return { at_ms: at_age(age), sound: { peak: BURST_PEAK, layers: [[beep(hz, ms, 'sine')]] } }
	})
	const [before = 0, last = 0] = moves.slice(-2)

	return [...bursts, { at_ms: at_age(last + last - before), sound: CHOSEN }]
}

const run_board_sound_skynet_notice = {
	BED_PEAK,
	CALL,
	CLOSE,
	PEAK,
	VISION_PEAK,
	blink_cues,
	cursor_cues,
}

export { run_board_sound_skynet_notice }
