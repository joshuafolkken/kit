import type { Band } from './run-board-sound-filter'
import { run_board_sound_shape, type Tone } from './run-board-sound-shape'
import { run_board_sound_trace, type Knot, type Partial } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'

// The skynet theme's sounds synthesised from values measured on the Terminator films, each part's
// source named beside it (video id and second). Study stage: as measured, levels kept in their
// measured order under the board's loudness; a value the measurement lacked is marked "Filled". The
// numbers in the code are the measured values; the comments say what each is and where it was read.
// The OPENING's reboot sequence: `run-board-sound-skynet-opening.ts`.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { tone } = run_board_sound_shape
const { at_level, band_hiss, beep, rest } = run_board_sound_voice
const { family } = run_board_sound_trace
// Filled: no decay was measured on a held burst, so it holds its level to its end.
const HELD_MS = 60_000
// The bursts' band as read on the clips' average spectra: strongest around 4-6 kHz, falling away
// below 3 kHz and above, gone past 15 kHz (where the uploads cut anyway). Filled: first-order edges.
const BURST_BAND: Band = { low_hz: 3000, high_hz: 15_000 }
// The reboot's bursts (D8kezWRetKA from 7.00 s, all six read full-band, 4096-point spectra over each
// burst): a band peaked at ~5 kHz falling away on both sides — 3 kHz ~6 dB, 2 kHz ~12 dB, 1 kHz ~20 dB
// under it; 8 kHz ~7 dB, 10 kHz ~13 dB, 12 kHz ~22 dB under — a two-pole band-pass at 5.5 kHz, q 2,
// with first-order edges at 1.5 and 9 kHz, holds it within ~2 dB from 1.5 to 11 kHz (above, a few dB
// bright). Combed: notches at ~3.2, 3.9, 4.55, 5.4, 6.15, 6.85 and 7.5 kHz, 717 Hz apart. Nothing
// below 1 kHz starts or ends with a burst: no thump.
const REBOOT_BAND: Band = {
	low_hz: 1500,
	high_hz: 9000,
	peak: { hz: 5500, q: 2 },
	comb_hz: 717,
}

// A stretch of a reboot burst: its length, its level beside the burst's loudest (0: a gap), and its
// decay's time constant (`HELD_MS`: none).
type Stretch = readonly [ms: number, level: number, decay_ms: number]

// A burst: its stretches one after another, at `peak`, in `band` (the reboot's by default).
function reboot_burst(
	stretches: ReadonlyArray<Stretch>,
	seed: number,
	peak: number,
	band: Band = REBOOT_BAND,
): Sound {
	const layer = stretches.map(([ms, level, decay_ms], index) =>
		level === 0 ? rest(ms) : at_level(level, band_hiss(band, ms, decay_ms, seed + index)),
	)

	return { peak, layers: [layer] }
}

// The first burst, as the picture comes on (7.00 s): on at once, ~105 ms near its top, then ~6 dB
// down and dying away ~9 dB a 150 ms, gone at ~0.31 s.
const FIRST_BURST: ReadonlyArray<Stretch> = [
	[105, 1, 300],
	[205, 0.5, 120],
]

// A tone at `level` of its sound's loudest part.
function toned(level: number, spec: Tone): Segment {
	return { samples: () => tone(spec).map((value) => value * level) }
}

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
	BURST_BAND,
	FIRST_BURST,
	HELD_MS,
	LETTER,
	LETTER_MS,
	REBOOT_BAND,
	TYPED_END,
	reboot_burst,
}

export { run_board_sound_skynet_film }
export type { Stretch }
