import type { Band } from './run-board-sound-filter'
import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Tone } from './run-board-sound-shape'
import { run_board_sound_trace, type Knot, type Partial } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'
import { run_board_theme_host_state } from './run-board-theme-host-state'

// The skynet theme's sounds synthesised from values measured on the Terminator films, each part's
// source named beside it (video id and second). Study stage: as measured, levels kept in their
// measured order under the board's loudness; a value the measurement lacked is marked "Filled". The
// numbers in the code are the measured values; the comments say what each is and where it was read.
// Each sound sits on the tube's own moments (`run-board-theme-host-tube.ts`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { TICK_MS } = run_board_theme_host_state
const { tone } = run_board_sound_shape
const { at_level, band_hiss, beep, rest } = run_board_sound_voice
const { family } = run_board_sound_trace
// Filled: no decay was measured on a held burst, so it holds its level to its end.
const HELD_MS = 60_000
// The bursts' band as read on the clips' average spectra: strongest around 4-6 kHz, falling away
// below 3 kHz and above, gone past 15 kHz (where the uploads cut anyway). Filled: first-order edges.
const BURST_BAND: Band = { low_hz: 3000, high_hz: 15_000 }
// The reboot's bursts are combed (D8kezWRetKA, 7.06 s): notches about 735 Hz apart across
// 3-7.5 kHz. Filled: a comb of that spacing sets its notches up to a fifth of a step off the read ones.
const REBOOT_BAND: Band = { ...BURST_BAND, comb_hz: 735 }

// A tone at `level` of its sound's loudest part.
function toned(level: number, spec: Tone): Segment {
	return { samples: () => tone(spec).map((value) => value * level) }
}

// OPENING — T2's reboot, the vision switching on (video D8kezWRetKA from 7.06 s, measured full-band;
// zvRQonLjhFw from 6.0 s runs ~4% apart and no third upload settled which is the film's speed, so
// D8kezWRetKA's values stand). What the scene plays, picture by picture (video seconds): the red eye
// silent; the picture comes on as a line (7.0) and glitches with four noise bursts (onsets 7.08,
// 7.63, 8.38, 8.73) over a faint steady ~4 kHz tone; rising chirps and a ~650 Hz tone as REROUTE
// types (8.9-9.5); more bursts; nine beeps as ALTERNATE POWER types (10.65-12.5), the ~650 Hz tone
// under them to the eye's return. The bursts in their combed band (`REBOOT_BAND`). The thump's pitch
// as read under the bursts; its length and decay are filled.
function burst(ms: number, decay_ms: number, seed: number): Sound {
	return {
		peak: 0.07,
		layers: [
			[band_hiss(REBOOT_BAND, ms, decay_ms, seed)],
			[toned(0.35, { hz: 275, ms: 150, wave: 'sine', decay_ms: 80 })],
		],
	}
}

// The beep train: each beep on for its measured length at its measured period, with its 2nd and 3rd
// partials at their read levels. Pitch unconfirmed between two sources (1852-1895 Hz on D8kezWRetKA,
// 1938-1981 Hz on zvRQonLjhFw), built between them. The board's appearing holds three of the nine:
// the drawn opening ends before the film's typing would start (see `OPENING_CUES`).
const BEEP_MS = 128
const BEEP_GAP = rest(227.5 - BEEP_MS)

function beep_train(level: number, hz: number): Array<Segment> {
	const one = toned(level, { hz, ms: BEEP_MS, wave: 'sine' })

	return [one, BEEP_GAP, one, BEEP_GAP, one]
}

const BEEPS: Sound = {
	peak: 0.1,
	layers: [beep_train(1, 1874), beep_train(0.045, 3748), beep_train(0.015, 5622)],
}

// The steady tone under the glitching picture, ~-25 dB under the bursts. Filled: its onset as the
// first burst's end and its level held.
const STEADY: Sound = { peak: 0.004, layers: [[beep(3990, 2300, 'sine')]] }

// The film's sequence from the line on, at its own intervals and lengths: the first burst as the
// board's line runs out, the rest after it as on the film. The drawn opening ends 1.7 s after the
// line; the film's REROUTE chirps and ~650 Hz tone would start 0.12 s past it and the nine beeps 3.6 s
// past it, so they do not play here (the option: let the opening's track ring past the drawn
// opening). The fourth burst is cut by the opening's end.
const LINE_MS = 8 * TICK_MS
const OPENING_CUES: ReadonlyArray<Cue> = [
	{ at_ms: LINE_MS, sound: burst(200, 100, 9001) },
	{ at_ms: LINE_MS + 550, sound: burst(490, HELD_MS, 9002) },
	{ at_ms: LINE_MS + 220, sound: STEADY },
	{ at_ms: LINE_MS + 1300, sound: burst(200, 100, 9010) },
	{ at_ms: LINE_MS + 1650, sound: burst(250, HELD_MS, 9011) },
]

// Typing — T2's bar scene, text scrolling (video XPtVZ69lomk, 68.81-70.66 s: thirty ticks, averaged
// full-band): a ~1.9 kHz partial starts each tick and rings on to the next with a second swell; the
// main ~2.38 kHz burst rises, holds briefly and falls, its pitch rising a little as it sounds; 2.56 and
// 2.14 kHz partials beside it, at their read levels. The knots below are the averaged envelope. The
// board keeps its own pace, a letter a tick, a little quicker than the film's ticks.
const LETTER_MS = 50
const LETTER_PITCH: ReadonlyArray<Knot> = [
	[4, 2338],
	[20, 2396],
]
const LETTER_FAMILY: ReadonlyArray<Partial> = [
	{
		ratio: 1,
		levels: [
			[0, 0],
			[4, 0.45],
			[9, 1],
			[12, 1],
			[18, 0.32],
			[26, 0],
		],
	},
	{
		ratio: 2555 / 2367,
		levels: [
			[2, 0],
			[9, 0.6],
			[14, 0.6],
			[22, 0],
		],
	},
	{
		ratio: 2139 / 2367,
		levels: [
			[2, 0],
			[9, 0.45],
			[14, 0.45],
			[22, 0],
		],
	},
]
const LETTER_LOW: Partial = {
	ratio: 1,
	levels: [
		[0, 0],
		[3, 0.35],
		[10, 0.45],
		[20, 0.12],
		[31, 0.3],
		[40, 0.1],
		[LETTER_MS, 0],
	],
}
const LETTER: Sound = {
	peak: 0.12,
	layers: [
		[{ samples: () => family(LETTER_PITCH, LETTER_FAMILY) }],
		[{ samples: () => family([[0, 1898]], [LETTER_LOW]) }],
	],
}

// Typed end — T2's bar scene, MATCH finishing (video XPtVZ69lomk, 127.64 s; the same on CZlEiD6Nmnc
// 99.77 s and zzcdPA6qYAU 23.83 s): a short pure tone with a lower partial at under half its level,
// and with it a high part — noise across 2-9 kHz with partials at ~4.19 and ~4.42 kHz — that starts a
// little before the tone, swells with it, holds and fades after it, some 8 dB under the tone. The
// tone's pitch as read between the bins; its length as read. PROGRESS's and a typed line's alike.
const END_LEAD_MS = 45
const END_HIGH_BAND: Band = { low_hz: 2500, high_hz: 9000 }
const END_HIGH: ReadonlyArray<Partial> = [
	{
		ratio: 1,
		levels: [
			[0, 0],
			[45, 0.12],
			[200, 0.1],
			[260, 0],
		],
	},
	{
		ratio: 4420 / 4190,
		levels: [
			[0, 0],
			[45, 0.08],
			[200, 0.07],
			[260, 0],
		],
	},
]
const TYPED_END: Sound = {
	peak: 0.09,
	layers: [
		[rest(END_LEAD_MS), beep(1095, 41, 'sine')],
		[rest(END_LEAD_MS), toned(0.45, { hz: 818, ms: 41, wave: 'sine' })],
		[{ samples: () => family([[0, 4190]], END_HIGH) }],
		[at_level(0.3, band_hiss(END_HIGH_BAND, 260, 120, 9012))],
	],
}

const run_board_sound_skynet_film = {
	BEEPS,
	BURST_BAND,
	HELD_MS,
	LETTER,
	LETTER_MS,
	OPENING_CUES,
	REBOOT_BAND,
	TYPED_END,
}

export { run_board_sound_skynet_film }
