import type { Note } from './run-board-sound-codec-console'
import type { ChipNote } from './run-board-sound-codec-spu'
import type { Knot } from './run-board-sound-trace'

// The codec's WHINE cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

// The clip's values the fitted cue still reads: the opening whine's pitch track and start (its source
// model, pEarkcns2rk 3.14-4.60 s).
const WHINE_CLIP_AT = 15
const WHINE_CLIP_PITCH: ReadonlyArray<Knot> = [
	[5, 305.1],
	[10, 300.4],
	[20, 340.7],
	[25, 349.1],
	[30, 378.2],
	[35, 362.5],
	[40, 399.9],
	[45, 411.5],
	[50, 416.5],
	[60, 445.8],
	[75, 500.1],
	[85, 546.3],
	[90, 558.5],
	[95, 588.7],
	[100, 602.7],
	[115, 687.5],
	[130, 762.8],
	[150, 893.6],
	[160, 964.8],
	[175, 1081.9],
	[185, 1166.4],
	[190, 1175.6],
	[1420, 1174.7],
]

// The opening's whine on the SPU (pEarkcns2rk 3.14-4.60 s, scratch fit `harm.ts`, `env.ts`, the mean
// spectrum's floor, 2026-12-09): one 44.1 kHz sample per stretch of its timbre, each keyed on along the
// clip's rise to 1175 Hz (its pitch at the native speed), each recipe the clip's partials over that
// stretch: the glide's weight on h3-h6, the bright hold's on h6-h7, the tail's on h7 and h4. Clean: the clip's
// noise (most of its tail) is left out as the capture's, not the chip's; the tail's lines at their own
// share of the clip's tail. Every voice low-passed at WHINE_TOP, as the clip is.
const WHINE_PITCH = 1175
const WHINE_LENGTH = 1460

// Pitch knots as speeds of the sample at WHINE_PITCH, in the cue's ms.
function speed_from(pitch: ReadonlyArray<Knot>, at: number): Array<Knot> {
	return pitch.map(([ms, hz]) => [ms + at, hz / WHINE_PITCH])
}

// The glide's pitch knots in the voice's ms, refitted to the clip's h3 track (cue ms less the voice's
// start; scratch fix8b `chk.ts`, 2026-12-10, wherever the clip's two readings agree; fix8d, 2026-12-10);
// the knots where they do not set its phase against the twin's and the hold's; the voice's own knots
// after them.
const WHINE_GLIDE_PITCH: ReadonlyArray<Knot> = [
	[5, 300],
	[10, 291],
	[15, 331],
	[20, 336],
	[25, 347],
	[30, 385],
	[35, 357],
	[40, 406],
	[45, 418],
	[50, 414],
	[55, 436],
	[60, 446],
	[65, 468],
	[70, 494],
	[75, 500],
	[80, 524],
	[85, 545],
	[90, 570],
	[95, 587],
	[100, 604],
	[105, 639],
	[110, 660],
	[115, 688],
	[120, 719],
	[125, 737],
]

// The voice's pitch knots with the glide's refitted ones in place of its own over their span.
function refitted(pitch: ReadonlyArray<Knot>): Array<Knot> {
	const [last] = WHINE_GLIDE_PITCH.at(-1) ?? [0]

	return [...WHINE_GLIDE_PITCH, ...pitch.filter(([ms]) => ms > last)]
}

const WHINE_SPEED = speed_from(refitted(WHINE_CLIP_PITCH), WHINE_CLIP_AT)
// The hold keyed in at its own pitch, WHINE_PITCH, while the glide still rises to it, as the clip's
// hold lines are (scratch fix8b `chk.ts`); the speed before it sounds sets its phase against the
// glide's, whose h3-h4 it overlaps through the hold's start.
const WHINE_HOLD_SPEED: ReadonlyArray<Knot> = [
	[0, 1.0005],
	[185, 1.0005],
	[186, 1],
]
const WHINE_TAIL_ENVELOPE: ReadonlyArray<Knot> = [
	[186.8, 0],
	[201.8, 0.09],
	[371.8, 0.09],
	[386.8, 0.092],
	[541.8, 0.075],
	[576.8, 0.057],
	[611.8, 0.045],
	[671.8, 0.044],
	[706.8, 0.038],
	[786.8, 0.033],
	[841.8, 0.025],
	[956.8, 0.008],
	[996.8, 0.007],
	[1101.8, 0.005],
	[WHINE_LENGTH, 0],
]

function whine_note(
	harmonics: ReadonlyArray<readonly [number, number]>,
	gain: number,
	envelope: ReadonlyArray<Knot>,
	speed: ReadonlyArray<Knot> = WHINE_SPEED,
): Note {
	const instrument = { rate: 44_100, pitch: WHINE_PITCH, harmonics }

	return { instrument, length: WHINE_LENGTH, gain, envelope, speed }
}

const WHINE_GLIDE_NOTE = whine_note(
	[
		[1, 0.046],
		[2, 0.084],
		[3, 0.733],
		[4, 0.24],
		[5, 0.103],
		[6, 0.164],
		[7, 0.103],
		[8, 0.082],
		[9, 0.164],
		[10, 0.052],
	],
	1,
	[
		[0, 0],
		[17, 0],
		[19, 0.015],
		[20.5, 0.09],
		[21.5, 0.09],
		[23, 0.1],
		[25, 0.08],
		[28, 0.22],
		[31, 0.8],
		[34, 0.6],
		[38, 0.5],
		[42, 0.6],
		[46.8, 0.86],
		[55, 1.1],
		[59, 1.12],
		[61, 0.95],
		[65, 0.85],
		[81.8, 0.57],
		[92, 0.52],
		[110, 0.62],
		[136.8, 0.52],
		[170, 0.42],
		[190, 0.4],
		[201.8, 0.3],
		[220, 0.25],
		[240, 0.18],
		[260, 0.135],
		[280, 0.11],
		[300, 0.075],
		[320, 0.04],
		[334, 0.026],
		[340, 0.045],
		[346, 0.014],
		[360, 0],
	],
)
const WHINE_BRIGHT_NOTE = whine_note(
	[
		[1, 0.075],
		[2, 0.055],
		[3, 0.06],
		[4, 0.271],
		[5, 0.142],
		[6, 0.765],
		[7, 0.465],
		[8, 0.075],
		[9, 0.086],
	],
	1,
	[
		[186.8, 0],
		[201.8, 0.5],
		[311.8, 0.265],
		[366.8, 0.195],
		[371.8, 0.14],
		[378, 0.1],
		[386.8, 0],
	],
	WHINE_HOLD_SPEED,
)
const WHINE_TAIL_NOTE = whine_note(
	[
		[1, 0.234],
		[2, 0.067],
		[3, 0.335],
		[4, 0.45],
		[5, 0.234],
		[6, 0.401],
		[7, 0.5],
		[8, 0.04],
		[9, 0.06],
	],
	0.37,
	WHINE_TAIL_ENVELOPE,
	WHINE_HOLD_SPEED,
)
// The glide's upper partials, keyed in where the clip's band brightens, mid-glide, and held until the
// bright hold takes over (scratch xup `spec.ts`, 2026-12-09; fix8b `chk.ts`, 2026-12-10). A sample at
// the glide's speed cannot reach the clip's top band that early, so these play an octave up: half
// the multiples at twice the speed.
const WHINE_UPPER_LINES: ReadonlyArray<readonly [number, number]> = [
	[12, 1],
	[13, 0.9],
	[14, 0.8],
	[15, 0.7],
	[16, 0.6],
	[17, 0.5],
	[18, 0.5],
	[19, 0.5],
	[20, 0.5],
	[21, 0.5],
	[22, 0.5],
	[23, 0.5],
	[24, 0.5],
	[25, 0.5],
	[26, 0.5],
]
const UPPER_OCTAVE = 2
const WHINE_UPPER_NOTE = whine_note(
	WHINE_UPPER_LINES.map(([multiple, level]) => [multiple / UPPER_OCTAVE, level]),
	0.038,
	[
		[40, 0],
		[50, 0.42],
		[70, 0.42],
		[80, 0.8],
		[100, 0.85],
		[110, 0.8],
		[125, 1.15],
		[135, 1.2],
		[142, 1.6],
		[150, 0],
	],
	WHINE_SPEED.map(([ms, speed]): Knot => [ms, speed * UPPER_OCTAVE]),
)
// The glide's second tone: the clip's off-harmonic lines (its h6 as loud as the glide's h3, its h7 a
// little under) are a second voice gliding faster, up to the hold's pitch where the glide ends (scratch
// fix7 `twin.ts`, 2026-12-09; the knots before the hold refit to its h6/h7 tracks, scratch fix8
// `twin2.ts`; fix8b and fix8d `chk.ts`, 2026-12-10); knots in the cue's ms. The knots before it sounds, and those
// where it is still faint, set its phase against the glide's: the two tones' beat, as the clip's; the
// last ones before the hold set it against the hold's. It sounds on into the hold's start, as the
// clip's h6/h7 do.
const WHINE_TWIN_PITCH: ReadonlyArray<Knot> = [
	[0, 199],
	[20, 172],
	[30, 168],
	[35, 158],
	[40, 167],
	[45, 207],
	[50, 224],
	[55, 220],
	[60, 227],
	[65, 251],
	[70, 260],
	[75, 285],
	[80, 295],
	[85, 316],
	[90, 329],
	[95, 351.5],
	[100, 374.5],
	[105, 398],
	[110, 420],
	[115, 444.3],
	[120, 470.3],
	[125, 497.8],
	[130, 528.7],
	[135, 557.4],
	[140, 592.4],
	[145, 626.5],
	[150, 662],
	[155, 707],
	[160, 746],
	[165, 793],
	[170, 843],
	[175, 894],
	[180, 949],
	[185, 992],
	[190, 1066],
	[195, 1116],
	[198, 1175],
]
const WHINE_TWIN_NOTE = whine_note(
	[
		[1, 0.065],
		[2, 0.058],
		[3, 0.092],
		[4, 0.3],
		[5, 0.146],
		[6, 0.733],
		[7, 0.5],
		[8, 0.073],
		[9, 0.13],
	],
	1,
	[
		[0, 0],
		[21, 0],
		[25, 0.04],
		[33.8, 0.2],
		[46.8, 0.5],
		[60, 0.45],
		[81.8, 0.85],
		[100, 0.85],
		[120, 0.6],
		[136.8, 0.6],
		[170, 0.5],
		[190, 0.45],
		[200, 0.4],
		[210, 0],
	],
	speed_from(WHINE_TWIN_PITCH, 0),
)
// The clip's band top: its capture cuts the whine there, its 7-11 kHz band's share matched with the
// cut here (scratch fix3 `ana.ts`, 2026-12-09).
const WHINE_TOP = 10_500
const OPENING_WHINE_CHIP: ReadonlyArray<ChipNote> = [
	WHINE_GLIDE_NOTE,
	WHINE_TWIN_NOTE,
	WHINE_BRIGHT_NOTE,
	WHINE_TAIL_NOTE,
	WHINE_UPPER_NOTE,
].map((note) => ({ note, blocks: 150, top: WHINE_TOP }))

const run_board_sound_codec_cue_whine = { OPENING_WHINE_CHIP }

export { run_board_sound_codec_cue_whine }
