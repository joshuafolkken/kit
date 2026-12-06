import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Tone } from './run-board-sound-shape'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import { run_board_theme_skynet_threat } from './run-board-theme-skynet-threat'

// The skynet theme's NOTICE one-shots from the Terminator films (the bed: `run-board-sound-skynet-hud.ts`):
// its call, its peak, a sound on each blink, a burst on each move of the POSSIBLE RESPONSE cursor and
// its close. Pitches, lengths and spacings as measured, each beside its source (video id and second);
// levels by the board's loudness, kept in their measured order within a sound. "Filled: nearest
// measured sound" marks a slot whose action has no attributable sound on the film.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { TICK_MS, PEAK_TICKS, NOTICE_END } = run_board_theme_host_state
const { beep, rest } = run_board_sound_voice
const { cursor_of } = run_board_theme_skynet_threat

// A pure tone at `level` of its sound's loudest part.
function toned(level: number, spec: Tone): Segment {
	return { samples: () => run_board_sound_shape.tone(spec).map((value) => value * level) }
}

// Call — T2's bar scene, the beeps just before the vision switches on (video XPtVZ69lomk, 67.15-67.44 s),
// read on the clip: a first bit of stacked tones (904 Hz strongest, 1348, 1034 and 1185 Hz under it),
// then, after a short gap, a pure 1348 Hz beep with weaker 904 and 1185 Hz beside it; no glide. The
// beep's length as reported; the bit's as read. Confidence low: it may be the scene's ambience.
// Two stacked events of several pitches: flagged to the user as possibly heard as a phrase.
const CALL: Sound = {
	peak: 0.16,
	layers: [
		[beep(904, 130, 'sine')],
		[toned(0.55, { hz: 1348, ms: 130, wave: 'sine' })],
		[toned(0.45, { hz: 1034, ms: 130, wave: 'sine' })],
		[toned(0.45, { hz: 1185, ms: 130, wave: 'sine' })],
		[rest(150), toned(0.75, { hz: 1348, ms: 110, wave: 'sine' })],
		[rest(150), toned(0.35, { hz: 904, ms: 110, wave: 'sine' })],
		[rest(150), toned(0.25, { hz: 1185, ms: 110, wave: 'sine' })],
	],
}

// Filled: nearest measured sound, not the film's sound for this action — T2's Galleria, the pulse
// train while IDENT POSITIVE and then TARGET ACQUIRED show (video bhL8WlDHKaY, 21.5-22.77 s): pure
// 2110 Hz pulses at their measured length and period, a weak line near 4.2 kHz with each, and a
// 732 Hz drone under them, louder than the pulses as on the film. The peak sounds until the first
// blink's, so it holds three of the film's nine pulses.
const PULSE_MS = 134
const PULSE_GAP_MS = 145 - PULSE_MS
const PEAK_PULSES = 3
const LINE_LEVEL = 0.17

function pulses(hz: number, level: number): Array<Segment> {
	return Array.from({ length: PEAK_PULSES }, (_, index) => [
		...(index === 0 ? [] : [rest(PULSE_GAP_MS)]),
		toned(level, { hz, ms: PULSE_MS, wave: 'sine' }),
	]).flat()
}

const PEAK: Sound = {
	peak: 0.22,
	layers: [
		pulses(2110, 1),
		pulses(4199, LINE_LEVEL),
		[toned(1.8, { hz: 732, ms: 145 * (PEAK_PULSES - 1) + PULSE_MS, wave: 'sine' })],
	],
}

// The blink: the same film sound, one pulse a blink with its weak line. On the film the pulses run
// at a fixed rate, not timed to the text's flicker; the board places one on each blink.
const BLINK: Sound = {
	peak: 0.14,
	layers: [
		[beep(2110, PULSE_MS, 'sine')],
		[toned(LINE_LEVEL, { hz: 4199, ms: PULSE_MS, wave: 'sine' })],
	],
}

// Close (filled: nearest measured sound, not the film's sound for this action) — The Terminator's
// motel, the tone as the chosen response is written large (video zqNUtAar0s4, 37.9 s): a held
// 1163 Hz stretch, after which the vision's sounds simply stop, with no tail.
const CLOSE: Sound = { peak: 0.12, layers: [[beep(1163, 575, 'sine')]] }

// The same scene, as the highlight bar jumps down the list (video zqNUtAar0s4, from 37.1 s): pure
// bursts, the first two as reported (37.18 s, 37.35 s), the next six as read on the clip after them;
// one burst on each move of the POSSIBLE RESPONSE cursor, in the film's order. Their level under the
// close's, as on the film, and low enough that one over a blink stays under the peak.
const BURSTS: ReadonlyArray<readonly [hz: number, ms: number]> = [
	[1120, 104],
	[1163, 99],
	[1206, 52],
	[1120, 52],
	[1206, 29],
	[1120, 70],
	[1206, 29],
	[1120, 58],
]
const BURST_PEAK = 0.08

// The NOTICE's ticks since its peak's typing finished, at which the cursor lands on a new line
// (`run-board-theme-skynet-threat.ts` → `cursor_of`, which the picture draws by).
function cursor_moves(): Array<number> {
	const ages = Array.from({ length: NOTICE_END }, (_, age) => age)

	return ages.filter((age) => cursor_of(age) >= 0 && cursor_of(age) !== cursor_of(age - 1))
}

// A burst on each cursor move, from the NOTICE's start: its age 0 is the peak's last typing tick.
function cursor_cues(): Array<Cue> {
	return cursor_moves().map((age, index) => {
		const [hz, ms] = BURSTS[index % BURSTS.length] ?? [0, 0]

		return {
			at_ms: (PEAK_TICKS - 1 + age) * TICK_MS,
			sound: { peak: BURST_PEAK, layers: [[beep(hz, ms, 'sine')]] },
		}
	})
}

const run_board_sound_skynet_notice = { BLINK, CALL, CLOSE, PEAK, cursor_cues }

export { run_board_sound_skynet_notice }
