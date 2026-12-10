import { run_board_sound_click } from './run-board-sound-click'
import { run_board_sound_codec_calls } from './run-board-sound-codec-calls'
import { run_board_sound_codec_console, type Note } from './run-board-sound-codec-console'
import { run_board_sound_codec_console_map } from './run-board-sound-codec-console-map'
import { run_board_sound_codec_dial } from './run-board-sound-codec-dial'
import { run_board_sound_codec_items } from './run-board-sound-codec-items'
import type { Measured } from './run-board-sound-codec-measured'
import { run_board_sound_codec_menu } from './run-board-sound-codec-menu'
import { run_board_sound_codec_over } from './run-board-sound-codec-over'
import type { Source } from './run-board-sound-codec-source'
import { run_board_sound_codec_source_confirm } from './run-board-sound-codec-source-confirm'
import { run_board_sound_codec_source_opening } from './run-board-sound-codec-source-opening'
import { run_board_sound_codec_source_over } from './run-board-sound-codec-source-over'
import { run_board_sound_codec_spu, type ChipNote } from './run-board-sound-codec-spu'
import type { Spectrum } from './run-board-sound-flux-body'
import { run_board_sound_trace, type Knot } from './run-board-sound-trace'

// The codec cues fitted as console instruments (`run-board-sound-codec-console.ts`), the PS1 SPU way:
// each instrument measured once from its cleanest clip as one sample (its harmonic recipe at its
// native rate, its event-locked grain), each cue that instrument keyed on as a note (a speed, a glide,
// an envelope, a length). Read in scratch codec-fit (2026-12-09): a recipe is each partial's
// energy-weighted RMS share of the partials' summed amplitude along the clip, so the timbre stays one
// sample's while the note glides; an envelope is that summed amplitude, its knots kept where a straight
// line misses by over 8% of its peak on linear amplitude. Keyed by the measured or source data each
// one replaces, so a sound set plays the fitted notes where its map has them
// (`run-board-sound-palettes-codec.ts`). Computed, never recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { speed_of } = run_board_sound_codec_console_map
const { envelope_of } = run_board_sound_codec_console
const { OVER_WHINE } = run_board_sound_codec_source_over
const [, OVER_HELD] = OVER_WHINE.voices
const { CONFIRM_LOCK, CONFIRM_NEXT } = run_board_sound_codec_source_confirm
const { SELECT } = run_board_sound_codec_dial
const { ENTER: RING, WHINE } = run_board_sound_codec_source_opening
const { COUNTDOWN, RADAR_CLEAR } = run_board_sound_codec_items
const { CLOSE_TOP, HISS } = run_board_sound_codec_calls
const { BANG } = run_board_sound_codec_over
const { QB5 } = run_board_sound_codec_menu
const { measured_notes } = run_board_sound_codec_console_map
const { level_at } = run_board_sound_trace

// The game over's whine on the SPU, fitted to MHr3ag7B410 (scratch fit, 2026-12-09): the sound of
// syYug2rV1qQ 1.07-4.96 s pitched ×0.969 on every line, same timing. One 22.05 kHz sample of the fall's
// clusters played ever slower (OVER_FALL_PITCH, the top line in Hz at ms), a held voice of its own; both
// under one smooth level (OVER_LEVEL), cut at OVER_TOP as the clip is. No noise layer: the only noise is
// the ADPCM's own coding.
const OVER_LENGTH = 3885
const OVER_FALL_PITCH: ReadonlyArray<Knot> = [
	[0, 8511],
	[5, 8498],
	[115, 8439],
	[150, 8360],
	[238, 8168],
	[360, 7870],
	[500, 7628],
	[675, 7248],
	[1295, 6157],
	[1945, 5175],
	[2140, 4912],
	[2200, 4853],
	[2260, 4771],
	[2485, 4486],
	[2605, 4365],
	[3205, 4007],
	[3505, 3904],
	[3665, 3930],
	[3890, 3894],
]
const OVER_FALL_NATIVE = 8511
const OVER_LEVEL: ReadonlyArray<Knot> = [
	[0, 0],
	[4, 0.0007],
	[7, 0.001],
	[9, 0.0015],
	[11, 0.0025],
	[13, 0.004],
	[15, 0.022],
	[17, 0.12],
	[19, 0.3],
	[21, 0.6],
	[23, 0.8],
	[25, 1],
	[700, 0.99],
	[950, 0.95],
	[1200, 0.87],
	[1450, 0.8],
	[1700, 0.7],
	[1950, 0.6],
	[2200, 0.51],
	[2450, 0.42],
	[2700, 0.34],
	[2950, 0.27],
	[3200, 0.21],
	[3450, 0.115],
	[3700, 0.037],
	[3845, 0.03],
	[3860, 0],
]
// The fall sample: OVER_FALL_LOOP whole blocks (the clip's loop, its band under 500 Hz repeating every
// 1178 samples at 22.05 kHz whatever the speed), so its partials are the loop's harmonics, OVER_STEP of
// the top line apart. The top cluster (OVER_TOP_LINES, each `offset` loop harmonics from the top, at its
// dB) is the clip's squeal: its profile read per loop harmonic over about 70 cents, a bell with the clip's
// uneven steps. Every other cluster (OVER_CLUSTERS, a ratio to the top line, its power in dB re the top
// cluster's and its spread) spreads its power evenly over the loop harmonics within its spread of its
// ratio; the 0.96 and 1.038 clusters narrow, a fill over 0.473-0.500 and one at 0.975, the 0.933 texture
// single lines 0.6-1% apart. Every harmonic left between them, OVER_BED_LOW to OVER_BED_HIGH, holds the
// bed: each line at the dB of its OVER_BEDS stretch, the clip's level between its clusters there. The
// lines are listed in seeded order, so the sample's Schroeder phases fall on them at random, not as a
// chirp; OVER_TOP_SEED places the top cluster's lines, whose beat keeps the clip's squeal undulation
// (its 12-24 and 24-48 Hz shares and wobble), and OVER_SEED orders the rest, keeping the 0.933 texture's
// 4-12, 12-24 and 24-48 Hz shares and wobble, the 4-8 kHz shimmer and the pitch (scratch fix6e yardstick).
const OVER_FALL_RATE = 22_050
const OVER_FALL_LOOP = 42
const OVER_STEP =
	OVER_FALL_RATE / (OVER_FALL_LOOP * run_board_sound_codec_spu.BLOCK_SAMPLES * OVER_FALL_NATIVE)
const OVER_SPREAD = 0.012
const OVER_TOP_SEED = 459
const OVER_SEED = 438
const OVER_BED_LOW = 0.18
const OVER_BEDS: ReadonlyArray<readonly [from: number, database: number]> = [
	[OVER_BED_LOW, -34],
	[0.2, -30],
	[0.2085, -27],
	[0.2185, -25],
	[0.2237, -27.5],
	[0.2275, -30],
	[0.232, -23.5],
	[0.265, -26],
	[0.309, -30],
	[0.318, -22],
	[0.3291, -27],
	[0.339, -22],
	[0.3442, -17],
	[0.3492, -29],
	[0.3525, -20],
	[0.3605, -15],
	[0.366, -23.5],
	[0.3745, -20],
	[0.3945, -23.5],
	[0.4095, -26],
	[0.4145, -23.5],
	[0.537, -23],
	[0.56, -23.5],
	[0.7, -27],
	[0.7137, -22],
	[0.765, -19],
	[0.78, -22],
	[0.84, -20],
	[0.8724, -23],
	[0.8754, -20],
	[0.9308, -21],
	[0.9445, -19],
	[0.951, -15],
	[1.015, -18.5],
	[1.045, -15],
	[1.11, -22],
	[1.19, -25],
	[1.245, -30],
]
const OVER_BED_HIGH = 1.27
const OVER_TOP_LINES: ReadonlyArray<readonly [offset: number, database: number]> = [
	[-7, -7.5],
	[-6, -10],
	[-5, -6.5],
	[-4, -6.5],
	[-3, -3.5],
	[-2, -6],
	[-1, -1],
	[0, -1],
	[1, -1],
	[2, -2.5],
	[3, -5],
	[4, -4],
	[5, -2],
	[6, -5],
	[7, -2],
	[8, 0],
	[9, -6],
]
const OVER_CLUSTERS: ReadonlyArray<readonly [ratio: number, database: number, spread?: number]> = [
	[0.186, -21],
	[0.204, -20],
	[0.236, -11.5],
	[0.248, -15.5],
	[0.282, -17.5],
	[0.304, -21],
	[0.322, -17.5],
	[0.356, -6.5],
	[0.37, -8],
	[0.402, -19.9],
	[0.424, -16.9],
	[0.444, -17],
	[0.472, -3.4],
	[0.479, -8, 0.01],
	[0.492, -12.5, 0.016],
	[0.495, -16, 0.003],
	[0.504, -6, 0.006],
	[0.53, -12],
	[0.56, -18],
	[0.584, -16],
	[0.608, -16],
	[0.632, -17.5],
	[0.656, -14.7],
	[0.684, -12.4],
	[0.708, -12.2, 0.008],
	[0.732, -8],
	[0.756, -10.6],
	[0.79, -13.2],
	[0.816, -12.5, 0.008],
	[0.838, -12.8],
	[0.862, -11],
	[0.886, -10.5],
	[0.912, -9, 0.0085],
	[0.9286, -14, 0.0005],
	[0.934, -12, 0.0005],
	[0.9396, -12.5, 0.0005],
	[0.943, -10, 0.0005],
	[0.9495, -12.5, 0.0005],
	[0.96, -12.6, 0.005],
	[0.975, -12, 0.01],
	[1.038, -12.5, 0.005],
	[1.06, -10.5],
	[1.07, -8.7],
	[1.094, -12],
	[1.106, -11.7],
	[1.138, -11.4],
	[1.162, -15],
	[1.186, -15],
	[1.21, -19],
	[1.23, -18.2],
]
// The held voice (read on the clip's held part): lines a little apart with the comb of a looped sample
// (Hz and dB), its loop OVER_HELD_LOOP whole blocks at the chip's rate, the lines' beat kept.
const OVER_HELD_PITCH = 3391.6
const OVER_HELD_LOOP = 148
const OVER_HELD_LINES: ReadonlyArray<readonly [hz: number, database: number]> = [
	[3267.3, -8],
	[3277.4, -11],
	[3308.7, -11],
	[3319.1, -11],
	[3329.5, -13],
	[3339.7, -13],
	[3350.2, -9],
	[3371, 0],
	[3381.4, -6],
	[3391.6, -2],
	[3402.1, -9],
	[3412.4, -1],
	[3433.7, -12],
	[3453.7, -12],
]
// The voices' balance: the top cluster and the held voice each about 8 dB under the whole.
const OVER_FALL_GAIN = 0.1
const OVER_HELD_GAIN = 0.17
// The clip's band top: its capture cuts every voice there.
const OVER_TOP = 16_000
type Line = readonly [multiple: number, level: number]
type Random = ReturnType<typeof run_board_sound_click.seeded>

function amplitude(database: number): number {
	return 10 ** (database / 20)
}

// `items` in an order drawn from `random`.
function shuffled<Item>(items: ReadonlyArray<Item>, random: Random): Array<Item> {
	return items
		.map((item) => ({ item, key: random() }))
		.toSorted((left, right) => left.key - right.key)
		.map(({ item }) => item)
}

// Whether loop harmonic `index` lies within the top cluster's span of offsets.
function in_top_span(index: number): boolean {
	const own = Math.round(1 / OVER_STEP)
	const offsets = OVER_TOP_LINES.map(([offset]) => offset)

	return index >= own + Math.min(...offsets) && index <= own + Math.max(...offsets)
}

// The bed's dB re the top cluster's power at loop harmonic `index`: the last OVER_BEDS stretch it is in.
function bed_database(index: number): number {
	const stretch = OVER_BEDS.findLast(([from]) => index * OVER_STEP >= from)

	return stretch?.[1] ?? -Infinity
}

// The bed under the clusters: every loop harmonic from the first OVER_BEDS stretch to OVER_BED_HIGH of
// the top line that no cluster holds and the top cluster does not span, at its stretch's dB re the top
// cluster's power.
function bed_filled(powers: Map<number, number>, top: number): Map<number, number> {
	const filled = new Map(powers)
	const first = Math.ceil(OVER_BED_LOW / OVER_STEP)
	const last = Math.floor(OVER_BED_HIGH / OVER_STEP)

	for (let index = first; index <= last; index += 1) {
		if (!filled.has(index) && !in_top_span(index)) {
			filled.set(index, top * 10 ** (bed_database(index) / 10))
		}
	}

	return filled
}

// Each cluster's power (`top`, the top cluster's, times its dB) spread evenly over the loop harmonics
// within its spread (OVER_SPREAD unless set) of its ratio, by harmonic index; two clusters sharing one
// add their powers; the bed under them all.
function cluster_powers(top: number): Map<number, number> {
	const powers = new Map<number, number>()

	for (const [ratio, database, spread = OVER_SPREAD] of OVER_CLUSTERS) {
		const first = Math.ceil((ratio * (1 - spread)) / OVER_STEP)
		const last = Math.floor((ratio * (1 + spread)) / OVER_STEP)
		const share = (top * 10 ** (database / 10)) / (last - first + 1)

		for (let index = first; index <= last; index += 1) {
			powers.set(index, (powers.get(index) ?? 0) + share)
		}
	}

	return bed_filled(powers, top)
}

// The fall sample's lines: the top cluster's at the slots OVER_TOP_SEED's order gives them, every other
// cluster's in OVER_SEED's order in the slots left.
function over_fall_lines(): Array<Line> {
	const top = OVER_TOP_LINES.map(([offset, database]): Line => [
		1 + offset * OVER_STEP,
		amplitude(database),
	])
	const power = top.reduce((sum, [, level]) => sum + level * level, 0)
	const clusters = [...cluster_powers(power)].map(([index, share]): Line => [
		index * OVER_STEP,
		Math.sqrt(share),
	])

	const all = [...top, ...clusters]
	const rest = shuffled(all, run_board_sound_click.seeded(OVER_SEED))
		.filter((line) => !top.includes(line))
		.values()

	return shuffled(all, run_board_sound_click.seeded(OVER_TOP_SEED)).map((line) =>
		top.includes(line) ? line : (rest.next().value ?? line),
	)
}

const OVER_FALL_NOTE: Note = {
	instrument: { rate: OVER_FALL_RATE, pitch: OVER_FALL_NATIVE, harmonics: over_fall_lines() },
	length: OVER_LENGTH,
	gain: OVER_FALL_GAIN,
	envelope: OVER_LEVEL,
	speed: speed_of(OVER_FALL_PITCH),
}
const OVER_HELD_NOTE: Note = {
	instrument: {
		rate: 44_100,
		pitch: OVER_HELD_PITCH,
		harmonics: OVER_HELD_LINES.map(function line([hz, database]): Line {
			return [hz / OVER_HELD_PITCH, amplitude(database)]
		}),
	},
	length: OVER_LENGTH,
	gain: OVER_HELD_GAIN,
	envelope: OVER_LEVEL,
	at: OVER_HELD?.at ?? 0,
}
const OVER_WHINE_CHIP: ReadonlyArray<ChipNote> = [
	{ note: OVER_FALL_NOTE, blocks: OVER_FALL_LOOP, top: OVER_TOP },
	{ note: OVER_HELD_NOTE, blocks: OVER_HELD_LOOP, top: OVER_TOP },
]

// The opening's whine on the SPU (pEarkcns2rk 3.14-4.60 s, scratch fit `harm.ts`, `env.ts`, the mean
// spectrum's floor, 2026-12-09): one 44.1 kHz sample per stretch of its timbre, each keyed on along the
// clip's rise to 1175 Hz (its pitch at the native speed), each recipe the clip's partials over that
// stretch: the glide's weight on h3-h6, the bright hold's on h6-h7, the tail's on h7 and h4. Clean: the clip's
// noise (most of its tail) is left out as the capture's, not the chip's; the tail's lines at their own
// share of the clip's tail. Every voice low-passed at WHINE_TOP, as the clip is.
const [WHINE_VOICE] = WHINE.voices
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

const WHINE_SPEED = speed_from(refitted(WHINE_VOICE?.pitch ?? []), WHINE_VOICE?.at ?? 0)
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

// The opening's static on the SPU (uTocTDcE0PY 13.40-14.68 s): two one-shot ADPCM noise samples, the
// clip's burst and its darker thinning tail keyed as the burst ends, the tail's last swell, its faint
// whistles left out (far under the noise). Their band edges at order 16, like select, because the
// clip's bands are narrow and adjacent; the capture's cut at HISS_TOP. Its level against the call:
// `run-board-sound-palettes-codec.ts` → `HISS_PEAK`.
const HISS_ORDER = 16
const HISS_TOP = 10_000

// A static note: its noise sample at 22.05 kHz, `spectrum` its bands, on `envelope` from `at` ms.
function hiss_note(spectrum: Spectrum, envelope: ReadonlyArray<Knot>, at: number): Note {
	const grain = { spectrum, level: 1, seed: HISS.noise.seed, order: HISS_ORDER }

	return {
		instrument: { rate: 22_050, pitch: 0, harmonics: [], grain },
		length: envelope.at(-1)?.[0] ?? 0,
		gain: 1,
		envelope,
		at,
	}
}

const HISS_BURST_NOTE = hiss_note(
	[
		[500, 1500, 2.8],
		[1500, 4000, -2],
		[4000, 7000, -3.3],
		[7000, 8250, -4.9],
		[8250, 10_000, -6.3],
	],
	[
		[0, 0],
		[3, 0.42],
		[22, 0.45],
		[32, 0.7],
		[48, 1],
		[115, 1],
		[165, 0.88],
		[215, 0.97],
		[318, 0.95],
		[320, 0],
	],
	0,
)
const HISS_TAIL_NOTE = hiss_note(
	[
		[500, 1500, 1.5],
		[1500, 4000, 0.5],
		[4000, 5500, -2.8],
		[5500, 7000, -5.6],
		[7000, 8250, -8.1],
		[8250, 10_000, -13.7],
	],
	[
		[0, 0],
		[2, 0.45],
		[50, 0.38],
		[80, 0.33],
		[180, 0.2],
		[280, 0.17],
		[360, 0.12],
		[480, 0.09],
		[640, 0.06],
		[860, 0.04],
		[905, 0.2],
		[930, 0.06],
		[990, 0],
	],
	320,
)
const HISS_CHIP: ReadonlyArray<ChipNote> = [HISS_BURST_NOTE, HISS_TAIL_NOTE].map((note) => ({
	note,
	blocks: 0,
	top: HISS_TOP,
}))

// The game over's shot on the SPU (yuPnTSSbXBw 0.71-3.42 s, the shot alone): five one-shot ADPCM noise
// samples, each a span of the clip on that span's own envelope, as the higher spans die away sooner —
// its body (20-500 Hz, fine bands for the clip's 250-300 Hz hump), 0.5-2 kHz, 2-4 kHz, 4-6 kHz (all at
// 22.05 kHz) and its top (6-16 kHz, at 44.1 kHz); over them the clip's 9.5 kHz ring, a looped sine, its
// three bursts and its faint hold. Keyed on as a step, as the clip's shot starts. Read in scratch bang
// `fit.ts` (2026-12-10): band levels over the clip's loud span, each set from its render and corrected
// once; envelopes the clip's band levels window by window, smoothed past the attack, knotted wherever a
// straight line misses; each note's level from its render. The band edges at order 16, so no span
// spills into the next one's as it dies away.
const BANG_ORDER = 16

// A shot's noise note at `rate`, its `spectrum` on `envelope`.
function bang_noise(
	rate: number,
	seed: number,
	spectrum: Spectrum,
	envelope: ReadonlyArray<Knot>,
): Note {
	return {
		instrument: {
			rate,
			pitch: 0,
			harmonics: [],
			grain: { spectrum, level: 1, seed, order: BANG_ORDER },
		},
		length: envelope.at(-1)?.[0] ?? 0,
		gain: 1,
		envelope,
	}
}

const BANG_LOW_NOTE = bang_noise(
	22_050,
	7,
	[
		[20, 100, -15.7],
		[100, 150, -4.7],
		[150, 200, -4.7],
		[200, 250, -2.8],
		[250, 300, 0],
		[300, 350, -2.1],
		[350, 400, -2.5],
		[400, 500, -4.8],
	],
	[
		[0, 0],
		[1, 0.222],
		[35, 0.175],
		[105, 0.247],
		[125, 0.169],
		[155, 0.239],
		[225, 0.165],
		[285, 0.132],
		[305, 0.0973],
		[335, 0.105],
		[355, 0.076],
		[385, 0.124],
		[415, 0.0988],
		[465, 0.14],
		[545, 0.113],
		[655, 0.0974],
		[735, 0.0602],
		[835, 0.0684],
		[945, 0.0522],
		[965, 0.0433],
		[1015, 0.0469],
		[1485, 0.0188],
		[1905, 0.00879],
		[2315, 0.00305],
		[2535, 0.00142],
		[2695, 0.00104],
		[2700, 0],
	],
)
const BANG_LOW_MID_NOTE = bang_noise(
	22_050,
	17,
	[
		[500, 700, 0],
		[700, 1000, -6.9],
		[1000, 1500, -8.1],
		[1500, 2000, -9.1],
	],
	[
		[0, 0],
		[1, 0.207],
		[25, 0.272],
		[75, 0.223],
		[245, 0.141],
		[355, 0.0807],
		[385, 0.12],
		[455, 0.104],
		[495, 0.0946],
		[765, 0.0511],
		[825, 0.0483],
		[1135, 0.0247],
		[1265, 0.0219],
		[1485, 0.0133],
		[1925, 0.00556],
		[2275, 0.00185],
		[2465, 0.00112],
		[2665, 0.00056],
		[2695, 0.000555],
		[2700, 0],
	],
)
const BANG_MID_NOTE = bang_noise(
	22_050,
	57,
	[
		[2000, 2500, 0],
		[2500, 3000, -1.8],
		[3000, 4000, -2.4],
	],
	[
		[0, 0],
		[1, 0.174],
		[165, 0.116],
		[355, 0.045],
		[425, 0.0691],
		[505, 0.0549],
		[595, 0.052],
		[735, 0.0294],
		[825, 0.0316],
		[965, 0.0259],
		[1075, 0.0136],
		[1155, 0.0202],
		[1275, 0.0147],
		[1445, 0.00813],
		[1715, 0.00536],
		[1825, 0.00379],
		[2085, 0.00229],
		[2285, 0.000899],
		[2695, 0.000269],
		[2700, 0],
	],
)
const BANG_UPPER_MID_NOTE = bang_noise(
	22_050,
	67,
	[
		[4000, 5000, 0],
		[5000, 6000, -3],
	],
	[
		[0, 0],
		[1, 0.155],
		[65, 0.122],
		[125, 0.123],
		[225, 0.0635],
		[275, 0.0346],
		[345, 0.0208],
		[385, 0.049],
		[515, 0.029],
		[675, 0.0132],
		[705, 0.0116],
		[755, 0.0265],
		[855, 0.0162],
		[955, 0.013],
		[1065, 0.00532],
		[1115, 0.0124],
		[1225, 0.00773],
		[1385, 0.00432],
		[1415, 0.00319],
		[1515, 0.00513],
		[1785, 0.00153],
		[1875, 0.0024],
		[1985, 0.0017],
		[2195, 0.000445],
		[2485, 0.000156],
		[2695, 0.00009],
		[2700, 0],
	],
)
const BANG_TOP_NOTE = bang_noise(
	44_100,
	107,
	[
		[6000, 7000, 0],
		[7000, 8000, -4.8],
		[8000, 9000, -8.4],
		[9000, 10_000, -10.2],
		[10_000, 11_000, -14.3],
		[11_000, 12_000, -16],
		[12_000, 14_000, -22.6],
		[14_000, 16_000, -29.5],
	],
	[
		[0, 0],
		[1, 0.102],
		[195, 0.0307],
		[225, 0.0267],
		[245, 0.0157],
		[305, 0.00963],
		[325, 0.0308],
		[345, 0.0247],
		[355, 0.0123],
		[385, 0.0168],
		[465, 0.0104],
		[555, 0.00844],
		[585, 0.00965],
		[595, 0.00664],
		[705, 0.00296],
		[715, 0.00395],
		[735, 0.00719],
		[765, 0.0086],
		[835, 0.00466],
		[1065, 0.00124],
		[1075, 0.00143],
		[1105, 0.00379],
		[1135, 0.00383],
		[1225, 0.0021],
		[1415, 0.000727],
		[1475, 0.00153],
		[1555, 0.00124],
		[1685, 0.000631],
		[1785, 0.000357],
		[1845, 0.000713],
		[1935, 0.000524],
		[2195, 0.000104],
		[2695, 0.0000567],
		[2700, 0],
	],
)
// The ring: one 44.1 kHz sine looped over BANG_RING_LOOP blocks, its pitch the clip's median.
const BANG_RING_LOOP = 100
// One nudge after the fit: the fitted bursts stood over the clip's, so the whole ring is scaled down.
const BANG_RING_NUDGE = 0.6
const BANG_RING_ENVELOPE: ReadonlyArray<Knot> = [
	[0, 0],
	[305, 0],
	[315, 0.0153],
	[325, 0.0435],
	[345, 0.0553],
	[365, 0.029],
	[375, 0.00396],
	[385, 0.000668],
	[405, 0.000384],
	[475, 0.0003],
	[515, 0.000673],
	[545, 0.000509],
	[555, 0.00163],
	[565, 0.00908],
	[585, 0.0148],
	[625, 0.00224],
	[635, 0.000566],
	[675, 0.000474],
	[745, 0.000372],
	[765, 0.00532],
	[805, 0.00539],
	[835, 0.000279],
	[865, 0.000112],
	[995, 0.000102],
	[1095, 0.0000972],
	[1500, 0],
]
const BANG_RING_NOTE: Note = {
	instrument: { rate: 44_100, pitch: 9510, harmonics: [[1, 1]] },
	length: 1500,
	gain: BANG_RING_NUDGE,
	envelope: BANG_RING_ENVELOPE,
}
const BANG_CHIP: ReadonlyArray<ChipNote> = [
	...[BANG_LOW_NOTE, BANG_LOW_MID_NOTE, BANG_MID_NOTE, BANG_UPPER_MID_NOTE, BANG_TOP_NOTE].map(
		(note) => ({ note, blocks: 0 }),
	),
	{ note: BANG_RING_NOTE, blocks: BANG_RING_LOOP },
]

// The shot with less data, for SOUND 3 against SOUND 2's (the user's experiment, 2026-12-10): each of
// BANG_CHIP's noise spans stored at the lowest rate its top edge needs, the edge well under its half
// rate; every span but the body a loop of about 0.4 s (`run-board-sound-codec-spu.ts` → `grain_looped`,
// periodic by construction), each of its own length so no two loops line up, the decay still each
// note's envelope; the body one-shot. Per span: its note, its rate, its loop in blocks (0 one-shot) and
// its level against BANG_CHIP's, read once from the render against SOUND 2's (a scratch fit, 2026-12-10).
const SMALL_BANG_SPANS: ReadonlyArray<
	readonly [note: Note, rate: number, blocks: number, gain: number]
> = [
	[BANG_LOW_NOTE, 2000, 0, 1],
	[BANG_LOW_MID_NOTE, 8000, 114, 0.849],
	[BANG_MID_NOTE, 11_025, 165, 1.103],
	[BANG_UPPER_MID_NOTE, 16_000, 217, 1],
	[BANG_TOP_NOTE, 44_100, 646, 0.858],
]
const SMALL_BANG_CHIP: ReadonlyArray<ChipNote> = [
	...SMALL_BANG_SPANS.map(([note, rate, blocks, gain]) => ({
		note: { ...note, instrument: { ...note.instrument, rate }, gain },
		blocks,
	})),
	{ note: BANG_RING_NOTE, blocks: BANG_RING_LOOP },
]

// The radar clearing on the PS2's SPU2 at 48 kHz, fitted to 8twQWh_XpTs 5.03-6.06 s (scratch radar,
// 2026-12-10): one 48 kHz sample of the clip's 2100 Hz tone, its odd partials at the clip's levels
// against the fundamental, looped over RADAR_LOOP blocks (whole cycles of each); keyed twice, a short
// strike held flat and cut, then a strike held and let down in a straight line to silence, as the
// clip's linear decrease does, its pitch register lifted for a moment near its end (RADAR_RISE) as the
// clip's tone bends up. No noise layer: the clip's clicks are its key-ons, the only noise the ADPCM's
// own coding. The loop is 80 blocks, two of the tone's 40-block periods: the sample's first copy is
// coded from silence and the encoder has not settled within 40 blocks, so a 40-block loop repeated
// that unsettled coding error as a 42.9 Hz comb some 20 dB above a settled loop's.
const RADAR_LOOP = 80
const RADAR_RISE: ReadonlyArray<Knot> = [
	[0, 1],
	[674, 1],
	[678, 2110 / 2100],
	[694, 2110 / 2100],
	[698, 1],
]
const RADAR_INSTRUMENT = {
	rate: run_board_sound_codec_spu.SPU2_RATE,
	pitch: 2100,
	harmonics: [
		[1, 1],
		[3, 0.286],
		[5, 0.122],
		[7, 0.0471],
	],
} as const
const RADAR_CLEAR_CHIP: ReadonlyArray<ChipNote> = [
	{
		note: {
			instrument: RADAR_INSTRUMENT,
			length: 71,
			gain: 1,
			envelope: [
				[0, 0],
				[1, 0.181],
				[70, 0.181],
				[71, 0],
			],
			at: 24,
		},
		blocks: RADAR_LOOP,
		rate: run_board_sound_codec_spu.SPU2_RATE,
	},
	{
		note: {
			instrument: RADAR_INSTRUMENT,
			length: 854,
			gain: 1,
			envelope: [
				[0, 0],
				[1, 0.179],
				[102, 0.179],
				[854, 0],
			],
			speed: RADAR_RISE,
			at: 124,
		},
		blocks: RADAR_LOOP,
		rate: run_board_sound_codec_spu.SPU2_RATE,
	},
]

// The countdown's beat on the PS1's SPU (Metal Gear Solid, t1RhdhA-ygM 0.69-1.60 s, scratch countdown,
// 2026-12-10): 22.05 kHz looped samples, the voice's reading of them carrying their images. The blip,
// 1389 Hz's harmonics 1-3 at the clip's levels, held flat and let go; then the tone, 494.2 Hz's
// harmonics 1-8, its pitch register gliding up from half as the clip's does and held, its volume the
// clip's window by window, cut as the clip's is. The tone's timbre moves as the clip's does: one looped
// sample per timbre (COUNTDOWN_TIMBRES), all keyed together on one pitch register, so their partials
// stay in phase, cross-faded by voice volume. Each loop holds whole cycles of every partial
// (COUNTDOWN_TONE_LOOP: 32 of 494.1 Hz). Each envelope is the clip's level over the sample's RMS. No
// noise layer: the noise is the ADPCM's own.
const COUNTDOWN_BLIP_LOOP = 17
const COUNTDOWN_TONE_LOOP = 51
const COUNTDOWN_BLIP_RMS = 0.778
const COUNTDOWN_TONE_ENVELOPE: ReadonlyArray<Knot> = [
	[0, 0],
	[1, 0.0275],
	[14, 0.0296],
	[34, 0.0312],
	[54, 0.031],
	[74, 0.0282],
	[94, 0.0241],
	[114, 0.0182],
	[124, 0.0245],
	[144, 0.0201],
	[154, 0.0217],
	[174, 0.0221],
	[184, 0.0189],
	[194, 0.0236],
	[214, 0.0209],
	[254, 0.0221],
	[294, 0.0185],
	[314, 0.0185],
	[334, 0.0145],
	[384, 0.0163],
	[394, 0.0142],
	[434, 0.0149],
	[464, 0.0112],
	[484, 0.008],
	[514, 0.0095],
	[534, 0.0092],
	[584, 0.007],
	[634, 0.0094],
	[664, 0.0064],
	[694, 0.0056],
	[744, 0.0065],
	[784, 0.005],
	[801, 0.005],
	[802, 0],
]
const COUNTDOWN_TONE_SPEED: ReadonlyArray<Knot> = [
	[0, 0.5],
	[24, 0.573],
	[54, 0.678],
	[84, 0.805],
	[104, 0.9005],
	[114, 0.955],
	[124, 0.996],
	[130, 1],
]
// The tone's timbres, each at the note's ms it is heard alone (harmonics 1-8, h2 at 1): the glide's,
// h1 near h2; the hold's start, h3 over h2; its middle, h1 sunk; its end, h3 sunk too.
const COUNTDOWN_TIMBRES: ReadonlyArray<readonly [ms: number, levels: ReadonlyArray<number>]> = [
	[70, [0.79, 1, 0.88, 0.37, 0.168, 0.038, 0.014, 0.013]],
	[230, [0.376, 1, 1.26, 0.335, 0.184, 0.025, 0.013, 0.013]],
	[410, [0.126, 1, 0.76, 0.36, 0.19, 0.056, 0.014, 0.025]],
	[580, [0.178, 1, 0.25, 0.376, 0.13, 0.04, 0.022, 0.025]],
]

// Timbre `index`'s share of the tone: 1 at its ms, falling evenly to 0 at its neighbours' (the first
// whole before its ms, the last after).
function countdown_fade(index: number): Array<Knot> {
	return COUNTDOWN_TIMBRES.flatMap(([ms], other): Array<Knot> =>
		Math.abs(other - index) <= 1 ? [[ms, other === index ? 1 : 0]] : [],
	)
}

// The tone's envelope under timbre `index`'s share, read at every envelope and fade knot.
function countdown_faded(index: number): Array<Knot> {
	const fade = countdown_fade(index)
	const times = new Set([...COUNTDOWN_TONE_ENVELOPE, ...fade].map(([ms]) => ms))

	return [...times]
		.toSorted((left, right) => left - right)
		.map((ms): Knot => [ms, level_at(COUNTDOWN_TONE_ENVELOPE, ms) * level_at(fade, ms)])
}

// The tone's voice for one timbre (the `index`-th), its levels scaled to an RMS of 1.
function countdown_tone([, levels]: (typeof COUNTDOWN_TIMBRES)[number], index: number): ChipNote {
	const harmonics = levels.map((level, at): [number, number] => [at + 1, level])

	return {
		note: {
			instrument: { rate: 22_050, pitch: 494.2, harmonics },
			length: 802,
			gain: Math.SQRT2 / Math.hypot(...levels),
			envelope: countdown_faded(index),
			speed: COUNTDOWN_TONE_SPEED,
			at: 45,
		},
		blocks: COUNTDOWN_TONE_LOOP,
	}
}

const COUNTDOWN_CHIP: ReadonlyArray<ChipNote> = [
	{
		note: {
			instrument: {
				rate: 22_050,
				pitch: 1389,
				harmonics: [
					[1, 1],
					[2, 0.417],
					[3, 0.195],
				],
			},
			length: 36,
			gain: 1 / COUNTDOWN_BLIP_RMS,
			envelope: [
				[0, 0],
				[1, 0.0296],
				[31, 0.0296],
				[36, 0],
			],
		},
		blocks: COUNTDOWN_BLIP_LOOP,
	},
	...COUNTDOWN_TIMBRES.map((timbre, index) => countdown_tone(timbre, index)),
]

// The dial's voice (NhIwPZgpxqc 3.56-3.84 s): six harmonics of 1762.5 Hz at 22.05 kHz, imaged, h6 the
// loudest; its grain the dial clip's (1gaEOHXsamo 1.69-3.31 s, played there 3 semitones up), its bands
// brought down the same 3 semitones. Render miss 3.1 dB against the clip (the source model's 5.4),
// top 20.5 kHz. Both confirms key it.
const DIAL_SHIFT = 2 ** (3 / 12)
const DIAL_CLIP_GRAIN: Spectrum = [
	[20, 300, -9],
	[300, 1000, -19],
	[1000, 2000, -15],
	[2000, 3000, -15],
	[3000, 4000, -18],
	[4000, 5000, -13],
	[5000, 6000, -16],
	[6000, 7000, -8],
	[7000, 8000, -13],
	[8000, 9000, 0],
	[9000, 10_000, -12],
	[10_000, 11_000, -8],
	[11_000, 12_000, -11],
	[12_000, 13_000, -16],
	[13_000, 14_000, -11],
	[14_000, 15_000, -20],
	[15_000, 16_000, -22],
	[16_000, 17_000, -34],
	[17_000, 18_000, -17],
	[18_000, 19_000, -36],
	[19_000, 20_000, -33],
]
const DIAL_GRAIN: Spectrum = DIAL_CLIP_GRAIN.map(function three_down([
	low,
	high,
	level,
]): Spectrum[number] {
	return [low / DIAL_SHIFT, high / DIAL_SHIFT, level]
})
const CONFIRM_NOTES: ReadonlyArray<Note> = [
	{
		instrument: {
			rate: 22_050,
			pitch: 1762.5,
			harmonics: [
				[1, 0.153],
				[2, 0.147],
				[3, 0.224],
				[4, 0.588],
				[5, 0.265],
				[6, 1],
			],
			imaged: true,
			grain: { spectrum: DIAL_GRAIN, level: 0.65, seed: 11 },
		},
		length: 160,
		gain: 1,
		envelope: { attack: 20, decay: 130, sustain: 0.8, release: 130 },
	},
]

// The dial's select on the PS1's SPU (Metal Gear Solid, 1gaEOHXsamo 6.2235-6.50 s, scratch select,
// 2026-12-10): three 22.05 kHz looped samples of the clip's tone, each its harmonics 1-4 at the clip's
// levels in that part, keyed one after another: the rise to the ping (1763 Hz, its third harmonic near
// the fundamental), the ping (near-sine), then the hold at the clip's lower 1724 Hz, cut as the clip's
// is and let down through its tail. Each envelope is the clip's fundamental window by window; the
// tail's is the clip's whole level there. Each loop is SELECT_LOOP blocks,
// whole cycles of every partial, long enough that the encoder has settled before the looped copy. No
// noise layer: the clip's broadband body under the tone is left out, the only noise the ADPCM's own.
const SELECT_LOOP = 80

// A select part: a 22.05 kHz looped sample of `pitch`'s harmonics 1-4 at `levels`, on `envelope` from
// `at` ms.
function select_part(
	pitch: number,
	levels: ReadonlyArray<number>,
	envelope: ReadonlyArray<Knot>,
	at: number,
): ChipNote {
	const harmonics = levels.map((level, index): [number, number] => [index + 1, level])

	return {
		note: {
			instrument: { rate: 22_050, pitch, harmonics },
			length: envelope.at(-1)?.[0] ?? 0,
			gain: 1,
			envelope,
			at,
		},
		blocks: SELECT_LOOP,
	}
}

const SELECT_CHIP: ReadonlyArray<ChipNote> = [
	select_part(
		1763,
		[1, 0.495, 0.676, 0.0452],
		[
			[0, 0],
			[5, 0.0000447],
			[10, 0.000141],
			[15, 0.000251],
			[20, 0.000501],
			[25, 0.001],
			[30, 0.00178],
			[47, 0.002],
			[52, 0.00141],
			[55, 0.000501],
			[62, 0.000501],
			[62.5, 0],
		],
		15,
	),
	select_part(
		1763,
		[1, 0.0519, 0.111],
		[
			[0, 0],
			[1, 0.0327],
			[10.5, 0.0327],
			[12, 0],
		],
		77,
	),
	select_part(
		1724,
		[1, 0.204, 0.182, 0.0403],
		[
			[0, 0],
			[1, 0.00141],
			[6, 0.00141],
			[11, 0.000178],
			[16, 0.000708],
			[21, 0.000501],
			[31, 0.000501],
			[36, 0.000562],
			[41, 0.00126],
			[46, 0.002],
			[51, 0.00251],
			[56, 0.00178],
			[61, 0.000891],
			[66, 0.000794],
			[71, 0.00141],
			[76, 0.00224],
			[86, 0.00251],
			[91, 0.00158],
			[96, 0.000794],
			[101, 0.000891],
			[106, 0.00158],
			[111, 0.00355],
			[116, 0.00447],
			[119.5, 0.00447],
			[120.5, 0.000355],
			[127, 0.000355],
			[133, 0.000251],
			[137, 0.000178],
			[141, 0.000158],
			[144, 0.0000794],
			[150, 0.0000447],
			[156, 0.0000398],
			[171, 0.0000316],
			[182, 0.0000251],
			[183, 0],
		],
		89,
	),
]

// The select with the clip's noise body, for SOUND 3 against SOUND 2's (the user's experiment,
// 2026-12-10): SELECT_CHIP and under it one one-shot 22.05 kHz ADPCM noise sample (the static's path,
// `hiss_note`), its bands the clip's level between the harmonic lines over the holds per 500 Hz, its
// envelope that level window by window (rising with the tone, up at the ping, cut with the hold; none
// in the tail, which SELECT_CHIP's hold note already carries at the clip's whole level), its level
// against the tone read once from the render (scratch select body, 2026-12-10). The clip is digital silence outside the select, so the body is no capture background.
const SELECT_BODY_GAIN = 0.0134
const SELECT_BODY_SPECTRUM: Spectrum = [
	[500, 1000, -11],
	[1000, 1500, -9],
	[1500, 3000, -2.5],
	[3000, 4500, 0],
	[4500, 5000, -3.7],
	[5000, 6000, -5.2],
	[6000, 7000, -11.2],
	[7000, 8000, -20.5],
	[8000, 9000, -33],
]
const SELECT_BODY_NOTE: Note = {
	...hiss_note(
		SELECT_BODY_SPECTRUM,
		[
			[0, 0],
			[12, 0.02],
			[22, 0.07],
			[32, 0.35],
			[40, 0.9],
			[50, 0.8],
			[60, 1],
			[70, 0.9],
			[77, 1],
			[78, 2],
			[88, 2],
			[90, 1.3],
			[100, 0.9],
			[110, 1.2],
			[125, 1.2],
			[150, 1],
			[160, 0.8],
			[190, 0.9],
			[208, 1],
			[209.5, 0],
		],
		0,
	),
	gain: SELECT_BODY_GAIN,
}
const SELECT_BODY_CHIP: ReadonlyArray<ChipNote> = [
	...SELECT_CHIP,
	{ note: SELECT_BODY_NOTE, blocks: 0 },
]

// The confirm on the PS1's SPU (Metal Gear Solid, uTocTDcE0PY 10.502 s as the codec comes on and
// 12.238 s as the frequency locks, the two alike; scratch confirm, 2026-12-10): two 22.05 kHz looped
// samples of one 1762.5 Hz tone drawn without band-limiting, so each harmonic over half the rate folds
// back under it (`folded`). The ping (CONFIRM_PING: harmonics 1-5, and the folds of 20-24 and 29 that beat
// with them) is keyed on at once and held CONFIRM_HOLD; the ring-out (CONFIRM_RING: the folds up to the
// 18th about as loud as the first five) is keyed on under the ping's last part (CONFIRM_RING_ON) and
// swells to its level as the ping cuts. Each line is the clip's level at that harmonic in dB re the
// loudest; the ring-out's envelope is the clip's level above the scene's music less the background's, in
// dB re the ping's, window by window, up to where the dial's first select covers it, then let down.
// CONFIRM_RING_GAIN is the ping's lines' power against the ring-out's. Both are low-passed at the
// sample's half rate: the clip carries none of the SPU's images over it. Each loop is CONFIRM_LOOP blocks, 47 cycles of the tone, so every fold makes whole cycles.
// No noise layer: the only noise is the ADPCM's own; the scene's music under 1 kHz is not the cue's.
type Fold = readonly [harmonic: number, database: number]

const CONFIRM_PITCH = 1762.5
const CONFIRM_RATE = 22_050
const CONFIRM_LOOP = 21
const CONFIRM_AT = 10
const CONFIRM_HOLD = 99
const CONFIRM_RING_ON = 55
const CONFIRM_RING_GAIN = 0.65
const CONFIRM_PING: ReadonlyArray<Fold> = [
	[1, -13.3],
	[2, -14.9],
	[3, -9.4],
	[4, 0],
	[5, -5.6],
	[7, -25],
	[20, -29],
	[21, -13.6],
	[22, -14.9],
	[23, -29.2],
	[24, -31],
	[29, -29.4],
]
const CONFIRM_RING: ReadonlyArray<Fold> = [
	[1, -9.1],
	[2, -7.7],
	[3, -5.3],
	[4, 0],
	[5, -9.2],
	[7, -0.7],
	[8, -13.8],
	[9, -10.6],
	[10, -4.7],
	[11, -6.1],
	[12, -16.5],
	[13, -15.4],
	[14, -21.8],
	[15, -13.6],
	[16, -15.6],
	[17, -8.4],
	[18, -11.4],
	[20, -17.8],
	[21, -11.2],
	[22, -14.1],
	[23, -28.2],
	[24, -27.4],
	[29, -16.5],
	[30, -25.4],
]
// The ring-out's level in dB re the ping's, from the ping's key-on.
const CONFIRM_RING_LEVELS: ReadonlyArray<Knot> = [
	[102, -9],
	[143, -9],
	[163, -14.2],
	[183, -17],
	[193, -16.4],
	[223, -12.5],
	[333, -12.3],
	[363, -17.4],
	[423, -17],
	[433, -20.4],
	[463, -19],
	[473, -23.4],
	[503, -23.4],
	[523, -20.3],
	[543, -16.7],
	[653, -16.7],
	[673, -20],
	[693, -20],
	[713, -23.3],
]
const CONFIRM_RING_END = 759

// How a confirm's samples are drawn: at `rate`, each line's SPU image at the 22.05 kHz sample's
// mirror drawn in where `is_imaged` (`confirm_lines`), low-passed at `top`.
interface ConfirmSampling {
	rate: number
	top: number
	is_imaged: boolean
}

const CONFIRM_IMAGE_DB = -11.2
const CONFIRM_IMAGE_AT = 9717
const CONFIRM_IMAGE_FALL = 0.0066

// A confirm sample's lines: each harmonic of the tone folded under half the 22.05 kHz rate (its multiple
// of the pitch and its level), and, where `is_imaged`, each one's image (CONFIRM_RATE - f) as the SPU's
// interpolation of the 22.05 kHz sample leaves it: CONFIRM_IMAGE_DB re its line at CONFIRM_IMAGE_AT,
// CONFIRM_IMAGE_FALL dB lower for each Hz the line stands under it.
function confirm_lines(folds: ReadonlyArray<Fold>, is_imaged: boolean): Array<Line> {
	const lines = folds.map(function folded([harmonic, database]): Line {
		const hz = (harmonic * CONFIRM_PITCH) % CONFIRM_RATE

		return [Math.min(hz, CONFIRM_RATE - hz) / CONFIRM_PITCH, amplitude(database)]
	})

	if (!is_imaged) return lines

	const images = lines.map(function image([multiple, level]): Line {
		const hz = multiple * CONFIRM_PITCH
		const database = CONFIRM_IMAGE_DB - CONFIRM_IMAGE_FALL * (CONFIRM_IMAGE_AT - hz)

		return [(CONFIRM_RATE - hz) / CONFIRM_PITCH, level * amplitude(database)]
	})

	return [...lines, ...images]
}

// A confirm part: a looped sample of `folds` (`confirm_lines`) drawn as `sampling` has it, its loop
// CONFIRM_LOOP blocks at 22.05 kHz and as long at any other rate, on `envelope` from `at` ms.
function confirm_part(
	folds: ReadonlyArray<Fold>,
	envelope: ReadonlyArray<Knot>,
	at: number,
	sampling: ConfirmSampling,
): ChipNote {
	const { rate, top, is_imaged } = sampling
	const harmonics = confirm_lines(folds, is_imaged)

	return {
		note: {
			instrument: { rate, pitch: CONFIRM_PITCH, harmonics },
			length: envelope.at(-1)?.[0] ?? 0,
			gain: 1,
			envelope,
			at,
		},
		blocks: (CONFIRM_LOOP * rate) / CONFIRM_RATE,
		top,
	}
}

// The ring-out's envelope from its key-on: `levels` (dB re the ping's, from the ping's key-on) at
// CONFIRM_RING_GAIN, from silence and back to it at `end` ms from the ping's key-on.
function confirm_ring_envelope(levels: ReadonlyArray<Knot>, end: number): Array<Knot> {
	const knots = levels.map(([ms, database]): Knot => [
		ms - CONFIRM_RING_ON,
		CONFIRM_RING_GAIN * amplitude(database),
	])

	return [[0, 0], ...knots, [end - CONFIRM_RING_ON, 0]]
}

// The confirm's ping, then its ring-out of `folds` at `levels` to `end` (`confirm_ring_envelope`), both
// drawn as `sampling` has them.
function confirm_chip(
	folds: ReadonlyArray<Fold>,
	levels: ReadonlyArray<Knot>,
	end: number,
	sampling: ConfirmSampling,
): ReadonlyArray<ChipNote> {
	const ping: ReadonlyArray<Knot> = [
		[0, 0],
		[1, 1],
		[CONFIRM_HOLD, 1],
		[CONFIRM_HOLD + 3, 0],
	]
	const ring = confirm_ring_envelope(levels, end)

	return [
		confirm_part(CONFIRM_PING, ping, CONFIRM_AT, sampling),
		confirm_part(folds, ring, CONFIRM_AT + CONFIRM_RING_ON, sampling),
	]
}

const CONFIRM_CHIP = confirm_chip(CONFIRM_RING, CONFIRM_RING_LEVELS, CONFIRM_RING_END, {
	rate: CONFIRM_RATE,
	top: CONFIRM_RATE / 2,
	is_imaged: false,
})

// How the confirm as the frequency locks is drawn (uTocTDcE0PY 12.233 s; scratch confirm-lock,
// 2026-12-10): short, the clip's ring-out let down to CONFIRM_LOCK_END as the call's ring comes in
// right after, rather than rung on to CONFIRM_RING_END. The clip carries the SPU's images of the
// 22.05 kHz samples up to its own top, so the samples are drawn at CONFIRM_LOCK_RATE with the images
// in (`confirm_lines`) and low-passed at the clip's top (CONFIRM_LOCK_TOP).
const CONFIRM_LOCK_END = 177
const CONFIRM_LOCK_RATE = 44_100
const CONFIRM_LOCK_TOP = 16_400
const CONFIRM_LOCK_SAMPLING: ConfirmSampling = {
	rate: CONFIRM_LOCK_RATE,
	top: CONFIRM_LOCK_TOP,
	is_imaged: true,
}

// The confirm as the frequency locks, its ring-out as the clip lets it be heard (uTocTDcE0PY 12.230 s;
// scratch c10 `track.ts`, 2026-12-10): the confirm's ping (CONFIRM_PING), but a ring-out of only the
// lines that stand 6 dB or more over the scene's music in their band (the folds of the 2nd, 4th, 7th
// and 11th harmonics, 3.53, 7.05, 9.69 and 2.66 kHz), each at the clip's level re the ping's 7.05 kHz line, keyed
// up as the clip's is, from CONFIRM_HEARD_LEVELS' first knot. The other lines CONFIRM_RING carries are
// under the music in this clip; played alone they made a lower, rougher second tone under the ping.
const CONFIRM_HEARD_RING: ReadonlyArray<Fold> = [
	[2, -10],
	[4, -8],
	[7, 0],
	[11, -14],
]
const CONFIRM_HEARD_LEVELS: ReadonlyArray<Knot> = [
	[85, -40],
	[105, -6],
	[143, -6],
	[163, -11.2],
	[167, -11.2],
]
const CONFIRM_HEARD_CHIP = confirm_chip(
	CONFIRM_HEARD_RING,
	CONFIRM_HEARD_LEVELS,
	CONFIRM_LOCK_END,
	CONFIRM_LOCK_SAMPLING,
)

// The confirm as the clean rip has it (NhIwPZgpxqc 3.606 s, the SFX alone; scratch c10 `rip.ts`,
// 2026-12-10), the reference the user's ear chose twice over the in-game capture: SOUND 1's bright
// voice (CONFIRM_NOTES' six harmonics of 1762.5 Hz, the 6th the loudest) with the images of a
// 22.05 kHz sample at the rip's levels (CONFIRM_RIP_IMAGES), drawn into one looped sample at
// CONFIRM_LOCK_RATE and unfiltered. Coded without error feedback, its floor flat as the rip's: a
// 22.05 kHz sample raised to meet the interpolation's loss at the 6th lifts the coding noise under it
// against that line. Its envelope is the rip's: a click, the body under it falling slowly, cut at once
// and a quiet tail after. No noise layer: the rip's floor is the ADPCM's own.
const CONFIRM_RIP_HARMONICS: ReadonlyArray<Line> = [
	[1, 0.153],
	[2, 0.147],
	[3, 0.224],
	[4, 0.588],
	[5, 0.265],
	[6, 1],
]
// Each image (CONFIRM_RATE - f of a harmonic) in dB re the 6th harmonic's line, as the rip has them.
const CONFIRM_RIP_IMAGES: ReadonlyArray<Fold> = [
	[6, -2],
	[5, -22],
	[4, -23],
]
const CONFIRM_RIP_ENVELOPE: ReadonlyArray<Knot> = [
	[0, 0],
	[1, 1],
	[3, 0.63],
	[60, 0.63],
	[100, 0.5],
	[150, 0.4],
	[181, 0.35],
	[183, 0.018],
	[195, 0.01],
	[215, 0.0063],
	[228, 0.0018],
	[232, 0],
]
const CONFIRM_RIP_LINES: ReadonlyArray<Line> = [
	...CONFIRM_RIP_HARMONICS,
	...CONFIRM_RIP_IMAGES.map(function imaged([harmonic, database]): Line {
		return [CONFIRM_RATE / CONFIRM_PITCH - harmonic, amplitude(database)]
	}),
]
const CONFIRM_RIP_CHIP: ReadonlyArray<ChipNote> = [
	{
		note: {
			instrument: { rate: CONFIRM_LOCK_RATE, pitch: CONFIRM_PITCH, harmonics: CONFIRM_RIP_LINES },
			length: CONFIRM_RIP_ENVELOPE.at(-1)?.[0] ?? 0,
			gain: 1,
			envelope: CONFIRM_RIP_ENVELOPE,
			at: CONFIRM_AT,
		},
		blocks: (CONFIRM_LOOP * CONFIRM_LOCK_RATE) / CONFIRM_RATE,
		feedback: [],
	},
]

// The clean rips' coding (the user approved CONFIRM_RIP_CHIP by ear, 2026-12-10), for the cues of its
// family: each sample at CONFIRM_LOCK_RATE with the images a 22.05 kHz sample leaves drawn in as
// lines, coded without error feedback, unfiltered. Each image stands RIP_IMAGE_DB re its line at
// RIP_IMAGE_AT, RIP_IMAGE_FALL dB lower for each Hz the line stands under it: the line through the
// confirm rip's three images (CONFIRM_RIP_IMAGES), which the select's rip (1gaEOHXsamo) keeps too
// (its 3rd and 4th harmonics' images within 2 dB of it; scratch c11 `lines.ts`, 2026-12-10).
const RIP_IMAGE_DB = -2
const RIP_IMAGE_AT = 10_575
const RIP_IMAGE_FALL = 0.0046

// `lines` of a tone at `pitch` with each one's image (CONFIRM_RATE - f) at the rips' level.
function rip_imaged(lines: ReadonlyArray<Line>, pitch: number): Array<Line> {
	const images = lines.map(function image([multiple, level]): Line {
		const hz = multiple * pitch
		const database = RIP_IMAGE_DB - RIP_IMAGE_FALL * (RIP_IMAGE_AT - hz)

		return [(CONFIRM_RATE - hz) / pitch, level * amplitude(database)]
	})

	return [...lines, ...images]
}

// `chip` coded as the rips are: at CONFIRM_LOCK_RATE as long, `lines` its sample's lines, no error
// feedback.
function rip_coded(chip: ChipNote, lines: ReadonlyArray<Line>): ChipNote {
	const { instrument } = chip.note
	const rate = instrument.rate ?? CONFIRM_RATE

	return {
		note: {
			...chip.note,
			instrument: { ...instrument, rate: CONFIRM_LOCK_RATE, harmonics: lines },
		},
		blocks: (chip.blocks * CONFIRM_LOCK_RATE) / rate,
		feedback: [],
	}
}

// The ping's 7.05 kHz line in the rip's sample over its body (the 4th harmonic's 0.588 at 0.6).
const CONFIRM_ON_LINE = 0.35

// A part of the confirm as the codec comes on: a looped sample of `folds` (dB re the ping's 7.05 kHz
// line, folded as `confirm_lines` folds them) with their images at the rips' level, coded as the rips
// are, on `envelope` (dB re the ping's 7.05 kHz line, from silence and back to it) from `at` ms.
function confirm_on_part(
	folds: ReadonlyArray<Fold>,
	envelope: ReadonlyArray<Knot>,
	at: number,
): ChipNote {
	const knots = envelope.map(([ms, database]): Knot => [ms, CONFIRM_ON_LINE * amplitude(database)])
	const end = envelope.at(-1)?.[0] ?? 0
	const note: Note = {
		instrument: { pitch: CONFIRM_PITCH, harmonics: [] },
		length: end + 1,
		gain: 1,
		envelope: [[0, 0], ...knots, [end + 1, 0]],
		at,
	}

	return rip_coded(
		{ note, blocks: CONFIRM_LOOP },
		rip_imaged(confirm_lines(folds, false), CONFIRM_PITCH),
	)
}

// The confirm as the codec comes on in the family of the approved confirm (uTocTDcE0PY 10.505 s;
// scratch c11 `lines.ts`, 2026-12-10). The rip has the ping alone (CONFIRM_RIP_CHIP), so the ping is
// the rip's sample, cut as this clip's ping is at CONFIRM_ON_CUT ms; the ring-out after it is this
// clip's, which the rip lacks: its lines that stand 6 dB or more over the scene's music (every fold of
// harmonics 1-11 up to 9.69 kHz, 10-30 dB over the music between them), each at its median over the
// ring in dB re the ping's 7.05 kHz line, on one envelope; the 9.69 kHz fold of the 7th swelling alone
// first as the ping cuts. Both in the rips' coding (`rip_imaged`, `rip_coded`); let down before the
// dial's first select.
const CONFIRM_ON_CUT = 100
const CONFIRM_ON_PING: ReadonlyArray<Knot> = [
	[0, 0],
	[1, 1],
	[3, 0.63],
	[60, 0.63],
	[CONFIRM_ON_CUT - 3, 0.51],
	[CONFIRM_ON_CUT, 0],
]
const CONFIRM_ON_SWELL_AT = 62
const CONFIRM_ON_SWELL: ReadonlyArray<Knot> = [
	[10, -18],
	[23, -15],
	[33, -10.5],
	[78, -10.5],
	[88, -14],
	[103, -30],
]
const CONFIRM_ON_RING_AT = 85
const CONFIRM_ON_RING: ReadonlyArray<Fold> = [
	[1, -29],
	[11, -23],
	[2, -24],
	[10, -23],
	[3, -21],
	[9, -29],
	[4, -18],
	[8, -27],
	[5, -25],
	[7, -18],
]
const CONFIRM_ON_RING_LEVELS: ReadonlyArray<Knot> = [
	[25, 1],
	[215, 0],
	[282, -2.5],
	[342, -4],
	[402, -7],
	[522, -7],
	[582, -10],
	[615, -12],
]
const CONFIRM_ON_RIP_CHIP: ReadonlyArray<ChipNote> = [
	rip_coded(
		{
			note: {
				instrument: { pitch: CONFIRM_PITCH, harmonics: [] },
				length: CONFIRM_ON_CUT,
				gain: 1,
				envelope: CONFIRM_ON_PING,
				at: CONFIRM_AT,
			},
			blocks: CONFIRM_LOOP,
		},
		CONFIRM_RIP_LINES,
	),
	confirm_on_part([[7, 0]], CONFIRM_ON_SWELL, CONFIRM_AT + CONFIRM_ON_SWELL_AT),
	confirm_on_part(CONFIRM_ON_RING, CONFIRM_ON_RING_LEVELS, CONFIRM_AT + CONFIRM_ON_RING_AT),
]

// The select in the family of the approved confirm (1gaEOHXsamo 6.2235-6.50 s, the select alone;
// scratch c11 `floor2.ts`, 2026-12-10): SELECT_CHIP's three parts and the clip's lines over them
// (SELECT_RIP_TOPS) with their images at the rips' level, coded as the rips are, and the select's noise body (SELECT_BODY_NOTE) as one one-shot noise sample at
// CONFIRM_LOCK_RATE without error feedback: its bands to 9 kHz, then the clip's images of them at
// 13-20 kHz (between the lines, in dB re its 3-4.5 kHz band, at their mean over the select: the clip's
// own stand 29-37 dB under that band as the parts change). Fed back, the 22.05 kHz body's coding
// noise stood 7-17 dB over the clip at 7-12 kHz, where the clip falls to its floor.

// A line of a tone in Hz, its level re the tone's fundamental.
type HzLine = readonly [hz: number, level: number]

// The clip's lines over the select's 3rd harmonic, the high tone the ear hears (tracked line by line,
// 2026-12-10): per part in SELECT_CHIP's order, each held within 30 Hz and 12-22 dB over the band's
// floor, their images at 15.3-16.4 kHz in the clip too; the rise's and the ping's at their median over
// the part, the hold's 3 dB over it, at the clip's band level there. The body's noise under them
// (SELECT_RIP_BODY_SPECTRUM) is cut by SELECT_RIP_LINE_CUT dB: as noise, 8 dB over the clip's floor
// with no line standing out, they lost the high tone.
const SELECT_RIP_TOPS: ReadonlyArray<ReadonlyArray<HzLine>> = [
	[
		[5750, 0.457],
		[6300, 0.157],
		[6390, 0.195],
		[6740, 0.188],
	],
	[[5730, 0.074]],
	[
		[5820, 0.343],
		[6300, 0.232],
		[6550, 0.202],
		[6670, 0.178],
	],
]
const SELECT_RIP_LINE_CUT = -8
const SELECT_RIP_BODY_SPECTRUM: Spectrum = SELECT_BODY_SPECTRUM.map(function cut([
	low,
	high,
	level,
]): Spectrum[number] {
	return [low, high, low >= 5000 && high <= 7000 ? level + SELECT_RIP_LINE_CUT : level]
})
const SELECT_RIP_IMAGES: Spectrum = [
	[13_000, 14_000, -45],
	[14_000, 15_000, -39],
	[15_000, 16_000, -37],
	[16_000, 17_000, -36],
	[17_000, 18_000, -38],
	[18_000, 19_000, -40],
	[19_000, 20_000, -46],
]
const SELECT_RIP_BODY_NOTE: Note = {
	...SELECT_BODY_NOTE,
	instrument: {
		...SELECT_BODY_NOTE.instrument,
		rate: CONFIRM_LOCK_RATE,
		grain: {
			spectrum: [...SELECT_RIP_BODY_SPECTRUM, ...SELECT_RIP_IMAGES],
			level: 1,
			seed: HISS.noise.seed,
			order: HISS_ORDER,
		},
	},
}
const SELECT_RIP_CHIP: ReadonlyArray<ChipNote> = [
	...SELECT_CHIP.map(function rip_select(chip, index): ChipNote {
		const { harmonics, pitch } = chip.note.instrument
		const lines = harmonics.map(([multiple, level]): Line => [
			multiple,
			run_board_sound_codec_spu.level_of(level),
		])
		const tops = (SELECT_RIP_TOPS[index] ?? []).map(([hz, level]): Line => [hz / pitch, level])

		return rip_coded(chip, rip_imaged([...lines, ...tops], pitch))
	}),
	{ note: SELECT_RIP_BODY_NOTE, blocks: 0, feedback: [] },
]

// The call's ring (BaL2ZnuNihM 0.26-3.10 s): two samples at a 16 kHz rate, imaged, 1178.5 and 1485 Hz
// with harmonics 1-4, trading as two notes, each with the ring's event-locked grain (the S1 model's noise
// spectrum). Envelopes knotted at 15% of their peak. Render miss 2.1 dB against the clip (the source
// model's 2.7), top 14.8 kHz against the clip's 13.7. Decided by the user's ear (2026-12-09).
const RING_LOW_ENVELOPE: ReadonlyArray<Knot> = [
	[0, 0],
	[15, 0.00973],
	[35, 0.152],
	[50, 0.192],
	[60, 0.168],
	[80, 0.0113],
	[90, 0.0141],
	[120, 0.19],
	[155, 0.0101],
	[190, 0.185],
	[200, 0.168],
	[215, 0.0365],
	[230, 0.0211],
	[260, 0.189],
	[295, 0.0238],
	[335, 0.0696],
	[360, 0.0169],
	[400, 0.0516],
	[440, 0.0225],
	[470, 0.206],
	[480, 0.178],
	[500, 0.0284],
	[515, 0.0445],
	[540, 0.187],
	[565, 0.0346],
	[575, 0.0178],
	[610, 0.197],
	[620, 0.167],
	[635, 0.0432],
	[645, 0.0255],
	[685, 0.197],
	[695, 0.173],
	[715, 0.0204],
	[895, 0.0577],
	[925, 0.016],
	[1090, 0.00738],
	[1120, 0.0263],
	[1140, 0.172],
	[1150, 0.195],
	[1160, 0.178],
	[1185, 0.0169],
	[1225, 0.187],
	[1255, 0.0172],
	[1265, 0.0259],
	[1285, 0.167],
	[1295, 0.188],
	[1325, 0.0165],
	[1365, 0.182],
	[1390, 0.0342],
	[1400, 0.0201],
	[1435, 0.0697],
	[1460, 0.0168],
	[1540, 0.0244],
	[1565, 0.186],
	[1575, 0.203],
	[1600, 0.0288],
	[1615, 0.0367],
	[1635, 0.168],
	[1645, 0.186],
	[1670, 0.0221],
	[1680, 0.0179],
	[1710, 0.191],
	[1720, 0.176],
	[1740, 0.0322],
	[1750, 0.0246],
	[1785, 0.201],
	[1795, 0.187],
	[1810, 0.055],
	[1820, 0.0197],
	[1995, 0.0586],
	[2075, 0.00865],
	[2835, 0],
]
const RING_HIGH_ENVELOPE: ReadonlyArray<Knot> = [
	[0, 0],
	[60, 0.00699],
	[85, 0.132],
	[110, 0.00393],
	[130, 0.0097],
	[155, 0.133],
	[165, 0.101],
	[175, 0.0287],
	[185, 0.00812],
	[200, 0.0116],
	[225, 0.124],
	[250, 0.00993],
	[270, 0.0102],
	[295, 0.13],
	[315, 0.0301],
	[330, 0.0076],
	[365, 0.033],
	[480, 0.0167],
	[505, 0.116],
	[530, 0.0159],
	[550, 0.0113],
	[575, 0.113],
	[595, 0.0205],
	[620, 0.0148],
	[645, 0.121],
	[665, 0.0162],
	[675, 0.00665],
	[695, 0.0182],
	[720, 0.134],
	[745, 0.0156],
	[790, 0.0433],
	[810, 0.0133],
	[860, 0.0408],
	[905, 0.0149],
	[930, 0.0444],
	[990, 0.00722],
	[1160, 0.0122],
	[1185, 0.135],
	[1215, 0.00595],
	[1235, 0.0231],
	[1250, 0.113],
	[1260, 0.136],
	[1285, 0.00787],
	[1305, 0.0222],
	[1320, 0.11],
	[1330, 0.128],
	[1350, 0.015],
	[1370, 0.0087],
	[1400, 0.128],
	[1420, 0.0195],
	[1430, 0.0062],
	[1535, 0.0352],
	[1580, 0.0154],
	[1605, 0.115],
	[1630, 0.0169],
	[1655, 0.0192],
	[1675, 0.112],
	[1700, 0.0177],
	[1720, 0.0142],
	[1745, 0.119],
	[1770, 0.00876],
	[1780, 0.00809],
	[1800, 0.0269],
	[1820, 0.132],
	[1845, 0.0181],
	[1860, 0.0147],
	[1890, 0.0444],
	[1915, 0.0129],
	[1960, 0.0389],
	[2010, 0.0161],
	[2030, 0.0461],
	[2090, 0.00725],
	[2835, 0],
]
const [RING_NOISE] = RING.noises

function ring_note(
	pitch: number,
	harmonics: ReadonlyArray<readonly [number, number]>,
	envelope: ReadonlyArray<Knot>,
	seed: number,
): Note {
	const grain = { spectrum: RING_NOISE?.spectrum ?? [], level: 0.4, seed }
	const instrument = { rate: 16_000, pitch, harmonics, imaged: true, grain }

	return { instrument, length: 2835, gain: 1, envelope }
}

const RING_NOTES: ReadonlyArray<Note> = [
	ring_note(
		1178.5,
		[
			[1, 0.862],
			[2, 1],
			[3, 0.126],
			[4, 0.323],
		],
		RING_LOW_ENVELOPE,
		7,
	),
	ring_note(
		1485,
		[
			[1, 0.828],
			[2, 1],
			[3, 0.121],
			[4, 0.271],
		],
		RING_HIGH_ENVELOPE,
		8,
	),
]

// The ring on the SPU: the decided notes' samples looped whole (RING_LOOP blocks at RING_RATE),
// clean of the grain (the clip's noise taken as the capture's), each edge cut to RING_EDGE ms as the
// clip's notes key on and off (the decided envelopes, knotted at 15% of their peak, rise and fall
// slower).
const RING_LOOP = 200
const RING_EDGE = 4
// An edge: one end over this many times the other's level.
const RISE_RATIO = 3
const TWICE = 2

// The knots from `from` up to `to`: an edge (one end over RISE_RATIO times the other) cut to `edge` ms
// about its middle, a fall one edge earlier (its knots, at 15% of the peak, lag the clip's key-off, which
// ends before the next key-on), held at each end around it; any other line as it is.
function edge_knots(from: Knot, to: Knot, edge: number): Array<Knot> {
	const [from_ms, from_level] = from
	const [to_ms, to_level] = to
	const is_steep = Math.max(from_level, to_level) > Math.min(from_level, to_level) * RISE_RATIO
	const middle = (from_ms + to_ms) / TWICE - (to_level < from_level ? edge : 0)
	const start = Math.max(from_ms, middle - edge / TWICE)
	const end = Math.min(to_ms, middle + edge / TWICE)

	if (!is_steep || end - start >= to_ms - from_ms) return [from]

	return [from, [start, from_level], [end, to_level]]
}

// `envelope` with each edge cut to `edge` ms, its loudness kept about where it was, its last line (the
// release to silence) as it is.
function sharpened(envelope: ReadonlyArray<Knot>, edge: number): Array<Knot> {
	const release = envelope.length - TWICE

	return envelope.flatMap(function knots(knot, index): Array<Knot> {
		const next = envelope[index + 1]

		return next === undefined || index === release ? [knot] : edge_knots(knot, next, edge)
	})
}

// The ring as pEarkcns2rk (0.32 s) has it, refitted on the SPU (2026-12-09): each note's sample at
// RING_RATE, carrying its harmonics and their 16 kHz images (RING_MIRROR - f, at the clip's RING_IMAGES
// dB re each line), so the sample's coding error reaches 16 kHz as the clip's floor does; its noise that
// error, the encoder feeding back its last twenty rounding errors by RING_FEEDBACK, a minimum-phase
// shaping fitted to the clip's floor (peaked over 1-3 kHz, 14 dB down at 0.5 kHz, lowest over 8-10 kHz,
// up again over 10-12 kHz) (scratch fix3 `design.ts`), 3.5 dB lower over 350-650 Hz, where the error
// stood 2-6 dB over the clip's floor (scratch fix8 `refit.ts`); its lines smeared as the clip's are, the
// game writing each note's pitch register a random RING_DRIFT about its speed every RING_DRIFT_MS; each
// note keyed on at its RING_ONSETS; the clip's short drop-outs and swells (`RING_GAPS`) carved into both
// notes; the release lifted (RING_TAIL_LIFT), held and cut at the clip's end (`RING_TAIL`).
const RING_RATE = 32_000
const RING_MIRROR = 16_000
const RING_IMAGES: ReadonlyArray<ReadonlyArray<number>> = [
	[-60, -40.1, -28, -19.1],
	[-53.1, -33.3, -18.6, -11.3],
]
const RING_FEEDBACK: ReadonlyArray<number> = [
	-1.3012, -1.7628, -1.7217, -0.816, 0.005, 0.8245, 1.5822, 1.7696, 1.7336, 1.4666, 0.8503, 0.2074,
	-0.1507, -0.3542, -0.4234, -0.3977, -0.2701, -0.2325, -0.1658, -0.1098,
]
const RING_DRIFT = 0.006
const RING_DRIFT_MS = 80
const RING_DRIFT_SEED = 11
// Each note's key-on: knots in ms and their share of the note's level at the last.
const RING_ONSETS: ReadonlyArray<ReadonlyArray<Knot>> = [
	[
		[0, 0.00006],
		[0.8, 0.00006],
		[1.5, 0.00015],
		[2.5, 0.00019],
		[3.5, 0.00017],
		[4.5, 0.00012],
		[5.5, 0.00012],
		[6.5, 0.0002],
		[7.5, 0.00021],
		[8.5, 0.00027],
		[9.5, 0.0004],
		[10.5, 0.00038],
		[11.5, 0.00034],
		[12.5, 0.0005],
		[13.5, 0.00067],
		[14.5, 0.00084],
		[15.5, 0.0006],
		[16.5, 0.0025],
		[17.5, 0.0024],
		[18.5, 0.0022],
		[19.5, 0.0043],
		[20.5, 0.012],
		[21.5, 0.009],
		[22.5, 0.012],
		[23.4, 0.045],
		[26.8, 0.045],
		[27.1, 0.6],
		[30, 1],
	],
	[
		[70, 0],
		[75, 1],
	],
]
// The clip's band top: the capture cuts the ring there.
const RING_TOP = 16_000
// A drop-out or swell: from and to ms, the dB the notes move by between (below zero a drop), reached and
// left over GAP_SLOPE ms.
type Gap = readonly [from: number, to: number, database: number]
const RING_GAPS: ReadonlyArray<Gap> = [
	// The swell as the strike settles (scratch fix8b `chk.ts`, 2026-12-10).
	[36, 40, 3],
	[164, 173, -8],
	[203, 213, -9],
	[303, 314, -6],
	[375, 383, -7],
	[447, 455, 8],
	[546, 552, 4],
	[738, 765, 3.5],
	[767, 776, -3.5],
	[797, 808, -8],
	[826, 848, -4.5],
	[848, 880, -3],
	[936, 955, -5],
	[966, 978, -3],
	[1004, 1036, 3],
	[1080, 1090, -3],
	[1093, 1103, 2.5],
	[1104, 1120, -5.5],
	[1165, 1175, -14],
	[1445, 1480, 4],
	[1548, 1556, -10],
	[1800, 1810, -10],
	[1830, 1870, 4],
	[1904, 1910, -9],
	[1940, 1952, -9],
	[1962, 1975, -3],
	[2010, 2030, -5],
	[2038, 2054, -5.5],
	[2054, 2066, 3],
	[2100, 2125, 2.5],
	[2125, 2163, 3.5],
	[2200, 2240, 2.5],
	[2410, 2430, -4],
	[2431, 2446, 3.5],
	[2469, 2474, -5],
	[2485, 2500, -2.5],
	[2515, 2539, -5],
	[2539, 2546, -10],
	[2572, 2584, 3.5],
	[2588, 2596, -2.5],
	[2660, 2690, -4],
]
const GAP_SLOPE = 2
// The release's lift, then its knots in ms and their share of the release's level, the last the cut.
const RING_TAIL_LIFT = 1.5
const RING_TAIL: ReadonlyArray<Knot> = [
	[2600, 0.35],
	[2700, 0.32],
	[2775, 0.2],
	[2776, 0],
]

// The speed knots of a note `length` ms long: every RING_DRIFT_MS a random RING_DRIFT either side of 1.
function drift(length: number, seed: number): Array<Knot> {
	const random = run_board_sound_click.seeded(seed)

	return Array.from({ length: Math.ceil(length / RING_DRIFT_MS) + 1 }, (_, index): Knot => {
		return [index * RING_DRIFT_MS, 1 + RING_DRIFT * (TWICE * random() - 1)]
	})
}

// `envelope` silent to the onset's first knot, rising along its knots to the envelope's level at its
// last, as it is after.
function keyed_on(envelope: ReadonlyArray<Knot>, onset: ReadonlyArray<Knot>): Array<Knot> {
	const [to] = onset.at(-1) ?? [0]
	const level = level_at(envelope, to)
	const rise = onset.map(([ms, share]): Knot => [ms, level * share])

	return [[0, 0], ...rise, ...envelope.filter(([ms]) => ms > to)]
}

// `envelope` with its release (its last line) lifted by RING_TAIL_LIFT and shaped and cut by RING_TAIL.
function tailed(envelope: ReadonlyArray<Knot>): Array<Knot> {
	const [from, level] = envelope.at(-TWICE) ?? [0, 0]
	const tail = RING_TAIL.map(([ms, share]): Knot => [ms, level * share])

	return [...envelope.slice(0, -TWICE), [from, level * RING_TAIL_LIFT], ...tail]
}

// The knots of a drop-out in `envelope`.
function gap_knots(envelope: ReadonlyArray<Knot>, [from, to, database]: Gap): Array<Knot> {
	const gain = amplitude(database)

	return [
		[from, level_at(envelope, from)],
		[from + GAP_SLOPE, level_at(envelope, from + GAP_SLOPE) * gain],
		[to - GAP_SLOPE, level_at(envelope, to - GAP_SLOPE) * gain],
		[to, level_at(envelope, to)],
	]
}

// `envelope` with each of `gaps` carved in, its own knots inside one dropped.
function gapped(envelope: ReadonlyArray<Knot>, gaps: ReadonlyArray<Gap>): Array<Knot> {
	const kept = envelope.filter(([ms]) => gaps.every(([from, to]) => !(ms >= from && ms <= to)))
	const carved = gaps.flatMap((gap) => gap_knots(envelope, gap))

	return [...kept, ...carved].toSorted((left, right) => left[0] - right[0])
}

// A decided ring note's envelope on the chip: its edges cut, keyed on at `onset`, its release refitted,
// the drop-outs carved.
function ring_envelope(note: Note, onset: ReadonlyArray<Knot>): Array<Knot> {
	const edged = sharpened(envelope_of({ ...note, gain: 1 }), RING_EDGE)

	return gapped(tailed(keyed_on(edged, onset)), RING_GAPS)
}

// A note's harmonics with their images: each harmonic mirrored about RING_MIRROR at its `images` dB.
function with_images(note: Note, images: ReadonlyArray<number>): Array<Line> {
	const { pitch, harmonics } = note.instrument
	const mirrored = harmonics.map(([multiple, level], index): Line => [
		RING_MIRROR / pitch - multiple,
		Number(level) * amplitude(images[index] ?? -Infinity),
	])

	return [...harmonics.map(([multiple, level]): Line => [multiple, Number(level)]), ...mirrored]
}

const RING_CHIP: ReadonlyArray<ChipNote> = RING_NOTES.map(function looped(note, index): ChipNote {
	const { pitch } = note.instrument
	const harmonics = with_images(note, RING_IMAGES[index] ?? [])
	const instrument = { rate: RING_RATE, pitch, harmonics }
	const envelope = ring_envelope(note, RING_ONSETS[index] ?? [])
	const speed = drift(note.length, RING_DRIFT_SEED + index)

	return {
		note: { ...note, instrument, envelope, speed },
		blocks: RING_LOOP,
		top: RING_TOP,
		feedback: RING_FEEDBACK,
	}
})

// The alert on the SPU, decided (the user approved it by ear, 2026-12-09), fitted on DVmL_6XyVhE
// 1.04-1.95 s and cross-checked on 29ayN0ExAFw at 0.63 s: a 285 -> 1324 Hz glide rich in sidebands (they carry the clip's noise; no noise layer), held at its
// start for ALERT_GLIDE_HOLD and swelling in as the clip does, then the ladder's lines (661.5 Hz x
// 2^(step/4)) keyed in turn, each its own 44.1 kHz sample (h2, h3 and a 1.2% detuned twin, none from
// 9.5 kHz up), its envelope the line's amplitude in the clip, a knot every step of the fit's frames,
// the tail's knots refitted on the clip's tail and ending where the clip's lines end.
const ALERT_BASE = 661.5
const ALERT_TOP = 9500
const ALERT_TWIN = 1.012
const ALERT_PARTIALS: ReadonlyArray<readonly [number, number]> = [
	[1, 1],
	[ALERT_TWIN, 0.9],
	[2, 0.45],
	[3, 0.3],
	[3 * ALERT_TWIN, 0.27],
]
const ALERT_GLIDE_FROM = 285
const ALERT_GLIDE_TO = 1324
const ALERT_GLIDE_HOLD = 30
const ALERT_GLIDE_KNOTS = 7
const ALERT_GLIDE_STEP = 20
const ALERT_SIDEBAND_HZ = 160
const ALERT_SIDEBANDS = 8
const ALERT_SIDEBAND_LEVEL = 0.4
const ALERT_SIDEBAND_FLOOR = 0.05

// The glide's sidebands: `ALERT_SIDEBAND_HZ` apart at its top about h1 and h2, each pair's level falling
// as the root of its order.
function alert_sidebands(): Array<readonly [number, number]> {
	return Array.from({ length: ALERT_SIDEBANDS }, (_, index) => index + 1).flatMap(
		function pairs(order) {
			const offset = (order * ALERT_SIDEBAND_HZ) / ALERT_GLIDE_TO
			const level = ALERT_SIDEBAND_LEVEL / Math.sqrt(order)

			return [1, 2].flatMap(function pair(multiple): Array<readonly [number, number]> {
				const upper = [multiple + offset, level] as const
				if (multiple - offset <= ALERT_SIDEBAND_FLOOR) return [upper]

				return [[multiple - offset, level], upper]
			})
		},
	)
}

// The glide's pitch: held at ALERT_GLIDE_FROM for ALERT_GLIDE_HOLD ms, then exponential to
// ALERT_GLIDE_TO in ALERT_GLIDE_KNOTS knots.
function alert_glide(): Array<Knot> {
	const last = ALERT_GLIDE_KNOTS - 1
	const glide = Array.from({ length: ALERT_GLIDE_KNOTS }, function knot(_, index): Knot {
		const hz = ALERT_GLIDE_FROM * (ALERT_GLIDE_TO / ALERT_GLIDE_FROM) ** (index / last)

		return [ALERT_GLIDE_HOLD + index * ALERT_GLIDE_STEP, hz / ALERT_GLIDE_TO]
	})

	return [[0, ALERT_GLIDE_FROM / ALERT_GLIDE_TO], ...glide]
}

const ALERT_GLIDE_LEVEL = 0.355
const ALERT_GLIDE: ChipNote = {
	note: {
		instrument: {
			rate: 44_100,
			pitch: ALERT_GLIDE_TO,
			harmonics: [...ALERT_PARTIALS, ...alert_sidebands()],
		},
		length: 200,
		gain: 1,
		envelope: [
			[0, 0],
			[5, 0.035],
			[10, 0.05],
			[20, 0.09],
			[30, 0.14],
			[55, 0.15],
			[75, 0.3],
			[130, ALERT_GLIDE_LEVEL],
			[150, ALERT_GLIDE_LEVEL],
			[190, 0],
		],
		speed: alert_glide(),
	},
	blocks: 150,
}
// Each line: its ladder step, when it is keyed (ms) and its envelope.
type AlertLine = readonly [step: number, at: number, envelope: ReadonlyArray<Knot>]
const ALERT_LINES: ReadonlyArray<AlertLine> = [
	[
		-4,
		130,
		[
			[0, 0],
			[10, 0],
			[20, 0.01],
			[40, 0.006],
			[50, 0.01],
			[60, 0.02],
			[70, 0.017],
			[80, 0.027],
			[90, 0.024],
			[100, 0.009],
			[120, 0.013],
			[130, 0.032],
			[140, 0.041],
			[150, 0.022],
			[160, 0.013],
			[180, 0.012],
			[190, 0.009],
			[200, 0.012],
			[240, 0.004],
			[270, 0.003],
			[340, 0.003],
			[350, 0],
		],
	],
	[
		-3,
		130,
		[
			[0, 0],
			[10, 0],
			[20, 0.015],
			[30, 0.009],
			[60, 0.017],
			[70, 0.009],
			[80, 0.013],
			[90, 0.012],
			[100, 0.007],
			[110, 0.008],
			[120, 0.012],
			[130, 0.032],
			[140, 0.036],
			[150, 0.018],
			[170, 0.017],
			[180, 0.011],
			[200, 0.007],
			[210, 0.012],
			[220, 0.011],
			[230, 0.005],
			[260, 0.002],
			[280, 0.004],
			[300, 0],
		],
	],
	[
		-2,
		130,
		[
			[0, 0],
			[10, 0],
			[20, 0.017],
			[30, 0.011],
			[60, 0.011],
			[80, 0.035],
			[90, 0.03],
			[100, 0.009],
			[110, 0.007],
			[120, 0.016],
			[140, 0.05],
			[150, 0.03],
			[160, 0.014],
			[170, 0.01],
			[190, 0.02],
			[210, 0.011],
			[220, 0.014],
			[240, 0.005],
			[290, 0.003],
			[300, 0],
		],
	],
	[
		-1,
		130,
		[
			[0, 0],
			[10, 0],
			[20, 0.018],
			[30, 0.023],
			[50, 0.009],
			[60, 0.009],
			[70, 0.013],
			[80, 0.021],
			[90, 0.009],
			[110, 0.015],
			[120, 0.015],
			[130, 0.036],
			[140, 0.048],
			[150, 0.02],
			[160, 0.007],
			[190, 0.011],
			[210, 0.011],
			[220, 0.018],
			[240, 0.007],
			[280, 0.005],
			[290, 0.007],
			[310, 0],
		],
	],
	[
		0,
		0,
		[
			[0, 0],
			[40, 0.096],
			[70, 0.029],
			[80, 0.097],
			[90, 0.261],
			[100, 0.262],
			[110, 0.108],
			[140, 0.038],
			[180, 0.177],
			[230, 0.868],
			[250, 0.51],
			[260, 0.432],
			[280, 0.454],
			[310, 0.317],
			[350, 0.307],
			[400, 0.105],
			[470, 0.022],
			[575, 0.003],
			[600, 0.045],
			[625, 0.028],
			[650, 0.006],
			[675, 0.001],
			[700, 0.018],
			[725, 0.005],
			[750, 0.003],
			[775, 0.002],
			[800, 0.005],
			[825, 0.001],
			[845, 0],
		],
	],
	[
		1,
		10,
		[
			[0, 0],
			[60, 0.084],
			[70, 0.064],
			[80, 0.17],
			[90, 0.428],
			[100, 0.603],
			[110, 0.387],
			[120, 0.097],
			[140, 0.078],
			[170, 0.108],
			[180, 0.258],
			[200, 0.733],
			[210, 0.778],
			[220, 0.739],
			[230, 0.811],
			[250, 0.768],
			[270, 0.811],
			[280, 0.695],
			[290, 0.662],
			[320, 0.917],
			[330, 0.835],
			[350, 0.506],
			[390, 0.179],
			[450, 0.053],
			[500, 0.067],
			[565, 0.049],
			[590, 0.063],
			[615, 0.14],
			[640, 0.022],
			[665, 0.014],
			[690, 0.027],
			[715, 0.019],
			[740, 0.002],
			[765, 0.001],
			[790, 0.005],
			[815, 0.006],
			[835, 0],
		],
	],
	[
		2,
		20,
		[
			[0, 0],
			[50, 0.112],
			[70, 0.047],
			[90, 0.086],
			[100, 0.264],
			[110, 0.301],
			[120, 0.14],
			[150, 0.032],
			[170, 0.146],
			[190, 0.591],
			[200, 0.687],
			[250, 0.858],
			[270, 0.697],
			[290, 0.867],
			[300, 0.858],
			[360, 0.176],
			[410, 0.184],
			[440, 0.209],
			[460, 0.129],
			[490, 0.159],
			[555, 0.037],
			[580, 0.057],
			[605, 0.142],
			[630, 0.005],
			[655, 0.003],
			[680, 0.007],
			[705, 0.062],
			[730, 0.003],
			[755, 0.008],
			[780, 0.007],
			[805, 0.016],
			[825, 0],
		],
	],
	[
		3,
		40,
		[
			[0, 0],
			[20, 0.061],
			[40, 0.266],
			[50, 0.194],
			[60, 0.056],
			[70, 0.076],
			[80, 0.301],
			[90, 0.643],
			[100, 0.723],
			[110, 0.314],
			[120, 0.038],
			[380, 0],
		],
	],
	[
		4,
		50,
		[
			[0, 0],
			[40, 0.174],
			[50, 0.165],
			[60, 0.08],
			[70, 0.049],
			[80, 0.086],
			[90, 0.319],
			[100, 0.493],
			[120, 0.605],
			[130, 0.512],
			[150, 0.153],
			[170, 0.039],
			[190, 0.042],
			[210, 0.183],
			[230, 0.366],
			[240, 0.285],
			[250, 0.137],
			[270, 0.132],
			[290, 0.273],
			[300, 0.265],
			[320, 0.128],
			[340, 0.186],
			[350, 0.226],
			[370, 0.152],
			[390, 0.043],
			[525, 0.01],
			[550, 0.001],
			[575, 0.001],
			[600, 0.006],
			[625, 0.004],
			[650, 0.001],
			[675, 0.007],
			[700, 0.003],
			[725, 0.004],
			[750, 0.004],
			[775, 0.002],
			[795, 0],
		],
	],
	[
		5,
		70,
		[
			[0, 0],
			[20, 0.105],
			[30, 0.297],
			[40, 0.405],
			[60, 0.095],
			[70, 0.106],
			[80, 0.38],
			[90, 0.562],
			[100, 0.557],
			[110, 0.648],
			[120, 0.506],
			[130, 0.283],
			[140, 0.13],
			[150, 0.05],
			[170, 0.084],
			[180, 0.227],
			[200, 0.629],
			[210, 0.596],
			[220, 0.334],
			[230, 0.313],
			[250, 0.631],
			[260, 0.715],
			[270, 0.631],
			[280, 0.46],
			[290, 0.55],
			[300, 0.734],
			[310, 0.679],
			[330, 0.258],
			[350, 0.058],
			[400, 0.072],
			[410, 0.025],
			[450, 0.048],
			[500, 0.01],
			[505, 0.001],
			[530, 0.036],
			[555, 0.001],
			[580, 0.014],
			[605, 0.008],
			[630, 0.018],
			[655, 0.004],
			[680, 0.001],
			[705, 0.002],
			[730, 0.001],
			[755, 0.001],
			[775, 0],
		],
	],
	[
		6,
		90,
		[
			[0, 0],
			[20, 0.056],
			[30, 0.185],
			[40, 0.205],
			[60, 0.032],
			[70, 0.027],
			[80, 0.117],
			[90, 0.41],
			[100, 0.571],
			[110, 0.454],
			[130, 0.089],
			[140, 0.03],
			[150, 0.089],
			[170, 0.689],
			[180, 0.733],
			[190, 0.382],
			[200, 0.303],
			[220, 0.618],
			[230, 0.644],
			[240, 0.51],
			[250, 0.7],
			[260, 1],
			[270, 0.932],
			[290, 0.264],
			[300, 0.119],
			[370, 0.16],
			[400, 0.027],
			[460, 0.075],
			[485, 0.015],
			[510, 0.063],
			[535, 0.027],
			[560, 0.028],
			[585, 0.004],
			[610, 0.002],
			[635, 0.001],
			[660, 0.003],
			[685, 0.001],
			[710, 0.001],
			[735, 0.01],
			[755, 0],
		],
	],
	[
		8,
		80,
		[
			[0, 0],
			[50, 0.082],
			[60, 0.238],
			[70, 0.322],
			[80, 0.332],
			[100, 0.58],
			[110, 0.599],
			[130, 0.326],
			[140, 0.404],
			[150, 0.409],
			[170, 0.173],
			[190, 0.294],
			[210, 0.162],
			[230, 0.219],
			[250, 0.188],
			[270, 0.056],
			[300, 0.073],
			[350, 0.023],
			[495, 0.024],
			[520, 0.022],
			[545, 0.002],
			[570, 0.003],
			[595, 0.002],
			[620, 0.005],
			[645, 0.004],
			[670, 0.001],
			[695, 0.001],
			[720, 0.001],
			[745, 0.001],
			[765, 0],
		],
	],
	[
		9,
		80,
		[
			[0, 0],
			[30, 0.055],
			[60, 0.055],
			[80, 0.387],
			[90, 0.41],
			[110, 0.645],
			[120, 0.651],
			[140, 0.383],
			[150, 0.373],
			[160, 0.286],
			[170, 0.258],
			[180, 0.358],
			[200, 0.319],
			[220, 0.534],
			[230, 0.531],
			[250, 0.238],
			[270, 0.229],
			[290, 0.117],
			[300, 0.105],
			[320, 0.185],
			[350, 0.046],
			[380, 0.092],
			[420, 0.037],
			[450, 0.068],
			[495, 0.037],
			[520, 0.009],
			[545, 0.024],
			[570, 0.005],
			[595, 0.006],
			[620, 0.001],
			[645, 0.011],
			[670, 0.001],
			[695, 0.001],
			[720, 0.002],
			[745, 0.004],
			[765, 0],
		],
	],
	[
		10,
		110,
		[
			[0, 0],
			[60, 0.08],
			[80, 0.556],
			[90, 0.703],
			[100, 0.586],
			[110, 0.302],
			[120, 0.143],
			[130, 0.199],
			[150, 0.389],
			[160, 0.311],
			[170, 0.359],
			[180, 0.519],
			[190, 0.532],
			[200, 0.331],
			[210, 0.244],
			[220, 0.311],
			[230, 0.261],
			[240, 0.149],
			[260, 0.186],
			[290, 0.071],
			[310, 0.161],
			[350, 0.074],
			[370, 0.151],
			[410, 0.047],
			[465, 0.049],
			[490, 0.002],
			[515, 0.001],
			[540, 0.005],
			[565, 0.001],
			[590, 0.008],
			[615, 0.003],
			[640, 0.006],
			[665, 0.003],
			[690, 0.001],
			[715, 0.001],
			[735, 0],
		],
	],
]
const ALERT_STEPS_PER_OCTAVE = 4

function alert_line([step, at, envelope]: AlertLine): ChipNote {
	const pitch = ALERT_BASE * 2 ** (step / ALERT_STEPS_PER_OCTAVE)
	const harmonics = ALERT_PARTIALS.filter(function below([multiple]): boolean {
		return multiple * pitch < ALERT_TOP
	})
	const length = envelope.at(-1)?.[0] ?? 0

	return {
		note: { instrument: { rate: 44_100, pitch, harmonics }, length, gain: 1, envelope, at },
		blocks: 150,
	}
}

const ALERT_CHIP: ReadonlyArray<ChipNote> = [
	ALERT_GLIDE,
	...ALERT_LINES.map(function keyed(line): ChipNote {
		return alert_line(line)
	}),
]

// The alert rougher and heavier, for SOUND 3 (the user's ear: rougher, grittier, heavier than the
// decided alert, 2026-12-10; DVmL_6XyVhE from 1.04 s, its floor a percentile per band): ALERT_CHIP over
// the clip's grit, the floor between its lines, one one-shot 22.05 kHz ADPCM noise sample. The clip
// stands silent before the alert and the second upload (29ayN0ExAFw) has the floor within 5 dB, so it
// is the alert's own, 10-30 dB over ALERT_CHIP's: flat from 50 Hz to 4 kHz (the low body under the
// lines too), 10 dB down to 10 kHz; its envelope the clip's floor over time, re its hold.
const ALERT_GRIT_GAIN = 0.9
const ALERT_GRIT_NOTE: Note = {
	...hiss_note(
		[
			[50, 450, 0],
			[450, 2000, -2],
			[2000, 4000, 0],
			[4000, 10_000, -10],
		],
		[
			[0, 0],
			[50, 0.02],
			[100, 0.15],
			[150, 0.6],
			[200, 1],
			[340, 1],
			[375, 0.56],
			[425, 0.32],
			[475, 0.16],
			[525, 0.08],
			[575, 0.05],
			[625, 0.032],
			[675, 0.02],
			[725, 0.01],
			[775, 0.007],
			[825, 0.003],
			[845, 0],
		],
		0,
	),
	gain: ALERT_GRIT_GAIN,
}
const ALERT_GRIT_CHIP: ReadonlyArray<ChipNote> = [
	...ALERT_CHIP,
	{ note: ALERT_GRIT_NOTE, blocks: 0 },
]

// A measured sound's noise as the console map plays it (grain-only notes), its bands from 4 kHz up at
// `top_db`: the sample's images now carry the top the noise stood in for.
function noise_notes(measured: Measured, top_database: number): Array<Note> {
	const notes = measured_notes(measured).filter(function is_noise(note: Note): boolean {
		return note.instrument.harmonics.length === 0
	})

	return notes.map(function quieter(note: Note): Note {
		const { grain } = note.instrument
		if (grain === undefined) return note
		const spectrum = grain.spectrum.map(function band([low, high, level]): Spectrum[number] {
			return [low, high, low >= 4000 ? top_database : level]
		})

		return { ...note, instrument: { ...note.instrument, grain: { ...grain, spectrum } } }
	})
}

// The countdown's beat (t1RhdhA-ygM 0.69-1.60 s): a 1389 Hz blip (harmonics 1-3), then one 22.05 kHz
// sample of 494.2 Hz's harmonics 1-8, imaged, gliding up an octave from 291 Hz and held, its timbre
// moving along it, over the measured noise. Render miss 4.8 dB against the clip (the measured lines'
// 5.7, top 13.3 kHz), top 20.6 kHz. Decided by the user's ear (2026-12-09).
const COUNTDOWN_NOTES: ReadonlyArray<Note> = [
	{
		instrument: {
			rate: 22_050,
			pitch: 1389,
			harmonics: [
				[1, 1],
				[2, 0.35],
				[3, 0.18],
			],
			imaged: true,
		},
		length: 45,
		gain: 0.06,
		envelope: { attack: 5, decay: 10, sustain: 0.8, release: 15 },
	},
	{
		instrument: {
			rate: 22_050,
			pitch: 494.2,
			harmonics: [
				[
					1,
					[
						[0, 0],
						[10, 0.819],
						[120, 0.599],
						[150, 0.314],
						[165, 0.586],
						[240, 0.17],
						[275, 0.417],
						[295, 0.329],
						[305, 0],
						[320, 0.252],
						[380, 0.374],
						[420, 0],
						[465, 0.172],
						[475, 0],
						[485, 0.241],
						[490, 0],
						[520, 0],
						[530, 0.28],
						[545, 0],
						[555, 0.375],
						[565, 0],
						[595, 0],
						[605, 0.464],
						[635, 0],
						[655, 0.371],
						[680, 0.429],
						[730, 0],
						[745, 0.306],
						[785, 0.552],
						[795, 0.489],
						[800, 0],
					],
				],
				[
					2,
					[
						[0, 0],
						[60, 0.939],
						[100, 1.28],
						[120, 0.958],
						[150, 1.04],
						[175, 0.754],
						[340, 1.24],
						[440, 1.09],
						[475, 1.42],
						[560, 1.26],
						[620, 1.48],
						[685, 1.24],
						[725, 1.49],
						[795, 1.34],
						[800, 0],
					],
				],
				[
					3,
					[
						[0, 0],
						[10, 0.822],
						[85, 1],
						[100, 0.684],
						[140, 1.18],
						[230, 1.25],
						[280, 0.922],
						[360, 0.832],
						[440, 1.02],
						[460, 0.815],
						[475, 0.365],
						[510, 0.653],
						[550, 0.315],
						[615, 0.222],
						[685, 0.671],
						[735, 0.108],
						[780, 0.467],
						[795, 0.32],
						[800, 0],
					],
				],
				[
					4,
					[
						[0, 0],
						[5, 0.256],
						[20, 0.34],
						[95, 0.302],
						[115, 0.0899],
						[125, 0.358],
						[170, 0.428],
						[225, 0.249],
						[310, 0.467],
						[530, 0.472],
						[570, 0.852],
						[620, 0.485],
						[700, 0.672],
						[725, 0.468],
						[795, 0.517],
						[800, 0],
					],
				],
				[
					5,
					[
						[0, 0],
						[5, 0.118],
						[115, 0],
						[130, 0.213],
						[515, 0.284],
						[615, 0],
						[660, 0.284],
						[705, 0],
						[765, 0.219],
						[785, 0],
					],
				],
				[
					6,
					[
						[0, 0],
						[775, 0],
						[795, 0.265],
						[800, 0],
					],
				],
				[
					7,
					[
						[0, 0],
						[695, 0],
						[710, 0.196],
						[770, 0],
						[780, 0.228],
						[795, 0.216],
						[800, 0],
					],
				],
				[
					8,
					[
						[0, 0],
						[555, 0],
						[570, 0.157],
						[710, 0],
						[720, 0.215],
						[730, 0],
					],
				],
			],
			imaged: true,
		},
		length: 840,
		gain: 1,
		envelope: [
			[0, 0],
			[10, 0.0252],
			[25, 0.0267],
			[45, 0.026],
			[100, 0.0154],
			[120, 0.0179],
			[140, 0.0159],
			[185, 0.0185],
			[200, 0.0171],
			[225, 0.0184],
			[235, 0.0167],
			[270, 0.0179],
			[285, 0.0142],
			[320, 0.0115],
			[415, 0.0121],
			[470, 0.00614],
			[520, 0.00688],
			[570, 0.00491],
			[620, 0.00741],
			[645, 0.00458],
			[750, 0.00468],
			[780, 0.0032],
			[800, 0.000305],
			[840, 0],
		],
		speed: [
			[0, 0.5888],
			[15, 0.5888],
			[55, 0.7325],
			[95, 0.9106],
			[135, 0.9895],
			[175, 1],
			[935, 1],
		],
		at: 65,
	},
	...noise_notes(COUNTDOWN, -40),
]

// The row's closing chime on the SPU (yuPnTSSbXBw 13.96-15.71 s, the PS1 effect alone): QB5's measured
// lines as looped sines (150 blocks), each on its level knots read off the clip's line over the
// render's, the fall held at the clip's 505.8 Hz and the steady lines at its 3554, 7040, 10698 and
// 14187 Hz; under them the clip's energy less the lines' as four one-shot ADPCM noise samples, 20-1080
// and 1080-2000 Hz at 11.025 kHz, 2000-3150 and 3150-6400 Hz at 22.05 kHz, each its bands' mean shape
// on its envelope read off the bands no line stands in. Read in scratch s2row (2026-12-10).
const QB5_LINE_LEVELS: ReadonlyArray<ReadonlyArray<Knot>> = [
	[
		[0, 0],
		[5, 0.00625],
		[10, 0.0099],
		[25, 0.00866],
		[40, 0.017],
		[160, 0.0418],
		[365, 0.0147],
		[405, 0.00892],
		[435, 0.00381],
		[515, 0.00383],
		[540, 0.00197],
		[545, 0],
		[565, 0],
		[570, 0.0026],
		[635, 0.00479],
		[705, 0.00267],
		[770, 0.00614],
		[865, 0.00262],
		[935, 0.00295],
		[1090, 0.000616],
		[1160, 0.00164],
		[1225, 0.000567],
		[1285, 0.00118],
		[1345, 0.00101],
		[1400, 0.000306],
		[1470, 0.000566],
		[1520, 0.000524],
		[1600, 0.000185],
		[1700, 0.00028],
		[1740, 0.000129],
		[1750, 0.0000895],
		[1755, 0],
		[1780, 0],
		[1790, 0.000129],
		[1825, 0.000233],
		[1895, 0.000162],
		[1925, 0.0000953],
		[1945, 0],
		[1960, 0],
		[1965, 0.0000694],
		[1985, 0.000108],
		[2030, 0.0000929],
		[2035, 0],
	],
	[
		[0, 0],
		[5, 0.000104],
		[10, 0.000104],
		[20, 0.000805],
		[40, 0.00397],
		[75, 0.0103],
		[150, 0.0196],
		[375, 0.0113],
		[380, 0.00855],
		[440, 0.00706],
		[455, 0.00444],
		[505, 0.00457],
		[520, 0.00366],
		[525, 0.00258],
		[575, 0.00307],
		[765, 0.0017],
		[835, 0.00157],
		[845, 0.001],
		[985, 0.000762],
		[1020, 0.000553],
		[1085, 0.000597],
		[1110, 0.000375],
		[1170, 0.000368],
		[1230, 0.000251],
		[1250, 0.000306],
		[1275, 0.000236],
		[1285, 0.000155],
		[1350, 0.000236],
		[1380, 0.000138],
		[1430, 0.000186],
		[1455, 0.00012],
		[1515, 0.000104],
		[1570, 0.0000591],
		[1620, 0.000103],
		[1630, 0.0000612],
		[1650, 0.0000596],
		[1700, 0.0000929],
		[1705, 0.0000604],
		[1725, 0.0000443],
		[1865, 0.0000588],
		[1900, 0.0000321],
		[1945, 0.0000481],
		[1980, 0.0000324],
		[2065, 0.0000289],
		[2085, 0.0000378],
		[2090, 0],
	],
	[
		[0, 0],
		[5, 0.0000458],
		[15, 0.0000494],
		[20, 0.000133],
		[25, 0.000133],
		[30, 0.000358],
		[45, 0.00195],
		[55, 0.00364],
		[80, 0.00645],
		[155, 0.0128],
		[325, 0.00795],
		[465, 0.00266],
		[555, 0.000603],
		[850, 0.000363],
		[885, 0.000264],
		[945, 0.00025],
		[1260, 0.000077],
		[1430, 0.0000402],
		[1440, 0.0000288],
		[1615, 0.00000908],
		[1760, 0],
		[2100, 0],
	],
	[
		[0, 0],
		[5, 0.0000114],
		[10, 0.0000114],
		[15, 0.0000316],
		[20, 0.0000316],
		[30, 0.000153],
		[60, 0.00103],
		[150, 0.00359],
		[375, 0.00138],
		[480, 0.000558],
		[505, 0.000262],
		[550, 0.0000807],
		[715, 0.0000163],
		[820, 0.00000845],
		[935, 0.00000704],
		[955, 0.00000263],
		[1030, 0.00000214],
		[1190, 0.00000129],
		[1195, 0],
		[1215, 0],
		[1220, 0.00000116],
		[1225, 0.00000118],
		[1245, 0.00000155],
		[1250, 0],
		[1695, 0],
	],
	[
		[0, 0],
		[15, 0.000015],
		[20, 0.0000366],
		[25, 0.0000366],
		[45, 0.000425],
		[55, 0.000789],
		[75, 0.000954],
		[95, 0.00196],
		[170, 0.00355],
		[220, 0.00242],
		[270, 0.00228],
		[300, 0.00161],
		[345, 0.0017],
		[380, 0.00104],
		[425, 0.000997],
		[450, 0.000655],
		[460, 0.000452],
		[500, 0.000414],
		[530, 0.00015],
		[560, 0.000016],
		[570, 0],
		[625, 0],
		[630, 0.000011],
		[660, 0],
		[1915, 0],
	],
]
// Each line's speed against QB5's: the clip's held pitch over the render's, the fall's only from its
// hold on.
const QB5_FALL_HOLD_MS = 295
const QB5_FALL_HOLD = 505.8 / 515.8
const QB5_LINE_SCALES = [1, 3554 / 3528, 7040 / 7056, 10_698 / 10_594.5, 14_187 / 14_122.5]

function qb5_speed(note: Note, index: number): ReadonlyArray<Knot> {
	const scale = QB5_LINE_SCALES[index] ?? 1

	return (note.speed ?? []).map(function held([ms, speed]): Knot {
		if (index > 0) return [ms, speed * scale]

		return [ms, ms >= QB5_FALL_HOLD_MS ? speed * QB5_FALL_HOLD : speed]
	})
}

const QB5_NOISE_AT = 35

// A fitted noise group as a one-shot ADPCM grain sample: keyed on at `at` ms at its native `rate`, its
// bands' shape on its envelope at `gain`.
function one_shot_noise(
	sample: { rate: number; at: number },
	grain: { seed: number; spectrum: Spectrum },
	gain: number,
	envelope: ReadonlyArray<Knot>,
): ChipNote {
	const { rate, at } = sample

	return {
		note: {
			instrument: { rate, pitch: 0, harmonics: [], grain: { ...grain, level: 1, order: 16 } },
			length: envelope.at(-1)?.[0] ?? 0,
			gain,
			envelope,
			at,
		},
		blocks: 0,
	}
}

// A measured sound's lines as the console map plays them, the noise left out.
function lines_of(measured: Measured): Array<Note> {
	return measured_notes(measured).filter(function is_line(note: Note): boolean {
		return note.instrument.harmonics.length > 0
	})
}

const QB5_CHIP: ReadonlyArray<ChipNote> = [
	...lines_of(QB5).map(function qb5_line(note, index): ChipNote {
		const envelope = QB5_LINE_LEVELS[index] ?? []

		return { note: { ...note, envelope, speed: qb5_speed(note, index) }, blocks: 150 }
	}),
	one_shot_noise(
		{ rate: 11_025, at: QB5_NOISE_AT },
		{
			seed: 7,
			spectrum: [
				[20, 100, -15.3],
				[100, 200, -13.5],
				[200, 300, -11.5],
				[300, 400, -8.1],
				[400, 510, -3.3],
				[510, 630, -2.5],
				[630, 770, -2.1],
				[770, 920, -2.4],
				[920, 1080, 0],
			],
		},
		0.0532,
		[
			[0, 0],
			[70, 0.35],
			[120, 0.41],
			[160, 0.45],
			[230, 0.94],
			[350, 0.8],
			[490, 0.58],
			[530, 0.42],
			[560, 0.45],
			[580, 0.39],
			[680, 0.37],
			[720, 0.33],
			[740, 0.24],
			[800, 0.28],
			[910, 0.18],
			[970, 0.16],
			[1030, 0.088],
			[1060, 0.11],
			[1090, 0.085],
			[1150, 0.076],
			[1180, 0.11],
			[1220, 0.075],
			[1280, 0.056],
			[1330, 0.054],
			[1400, 0.03],
			[1430, 0.034],
			[1440, 0.027],
			[1450, 0.036],
			[1500, 0.03],
			[1630, 0.014],
			[1660, 0.018],
			[1690, 0.014],
			[1720, 0.017],
			[1740, 0.014],
			[1750, 0.014],
			[1760, 0],
		],
	),
	one_shot_noise(
		{ rate: 11_025, at: QB5_NOISE_AT },
		{
			seed: 8,
			spectrum: [
				[1080, 1270, 0],
				[1270, 1480, -1.6],
				[1480, 1720, -1.6],
				[1720, 2000, -2.9],
			],
		},
		0.0906,
		[
			[0, 0],
			[70, 0.33],
			[130, 0.69],
			[180, 1],
			[230, 0.76],
			[260, 0.5],
			[340, 0.54],
			[420, 0.39],
			[470, 0.45],
			[520, 0.4],
			[550, 0.32],
			[700, 0.2],
			[710, 0.17],
			[760, 0.19],
			[820, 0.14],
			[1050, 0.077],
			[1070, 0.055],
			[1140, 0.056],
			[1230, 0.039],
			[1330, 0.031],
			[1370, 0.034],
			[1400, 0.025],
			[1520, 0.016],
			[1590, 0.013],
			[1690, 0.0091],
			[1710, 0.0077],
			[1750, 0.008],
			[1760, 0],
		],
	),
	one_shot_noise(
		{ rate: 22_050, at: QB5_NOISE_AT },
		{
			seed: 9,
			spectrum: [
				[2000, 2320, 0],
				[2320, 2700, -0.7],
				[2700, 3150, -0.8],
			],
		},
		0.0572,
		[
			[0, 0],
			[20, 0.14],
			[60, 0.4],
			[110, 1],
			[180, 0.52],
			[220, 0.49],
			[250, 0.37],
			[310, 0.34],
			[400, 0.25],
			[440, 0.2],
			[640, 0.13],
			[730, 0.082],
			[760, 0.096],
			[830, 0.06],
			[880, 0.062],
			[990, 0.036],
			[1320, 0.013],
			[1420, 0.01],
			[1610, 0.0044],
			[1730, 0.0037],
			[1750, 0.0029],
			[1760, 0],
		],
	),
	one_shot_noise(
		{ rate: 22_050, at: QB5_NOISE_AT },
		{
			seed: 10,
			spectrum: [
				[3150, 3700, 0],
				[3700, 4400, -5.6],
				[4400, 5300, -8.2],
				[5300, 6400, -12.1],
			],
		},
		0.0757,
		[
			[0, 0],
			[10, 0.14],
			[50, 0.97],
			[190, 0.47],
			[340, 0.15],
			[460, 0.11],
			[490, 0.12],
			[540, 0.08],
			[690, 0.035],
			[820, 0.03],
			[860, 0.025],
			[1000, 0.014],
			[1090, 0.011],
			[1140, 0.0095],
			[1380, 0.0043],
			[1750, 0.0019],
			[1760, 0],
		],
	),
]

// The codec's closing on the SPU, the progress's end (uTocTDcE0PY from 42.39 s, the measured sound's
// start, read 500 Hz and up as CLOSE is): CLOSE_TOP's measured lines as looped sines (150 blocks) at
// their measured levels; under them the clip's energy less the music before the sound and less the
// lines as six one-shot ADPCM noise samples, 510-920, 920-1480 and 1480-2320 Hz at 11.025 kHz,
// 2320-3700 and 3700-7700 Hz at 22.05 kHz and the top, 7700-15500 Hz, at 44.1 kHz, each its bands'
// mean shape on its own envelope, falling only from the burst's end on (what rises later is the
// scene's music). Read in scratch s2row (2026-12-10).
const CLOSE_NOISE_AT = 0
const CLOSE_TOP_CHIP: ReadonlyArray<ChipNote> = [
	...lines_of(CLOSE_TOP).map(function close_line(note): ChipNote {
		return { note, blocks: 150 }
	}),
	one_shot_noise(
		{ rate: 11_025, at: CLOSE_NOISE_AT },
		{
			seed: 18,
			spectrum: [
				[510, 630, -5.4],
				[630, 770, -2.4],
				[770, 920, 0],
			],
		},
		0.037,
		[
			[0, 0],
			[40, 0.65],
			[110, 0.94],
			[140, 0.62],
			[170, 0.43],
			[200, 0.49],
			[210, 0.34],
			[230, 0.23],
			[280, 0.36],
			[310, 0.58],
			[340, 0.37],
			[370, 0.83],
			[400, 0.37],
			[460, 0.59],
			[470, 0.51],
			[480, 0.16],
			[550, 0.13],
			[770, 0.1],
			[790, 0.1],
			[800, 0],
		],
	),
	one_shot_noise(
		{ rate: 11_025, at: CLOSE_NOISE_AT },
		{
			seed: 19,
			spectrum: [
				[920, 1080, -2.4],
				[1080, 1270, -0.3],
				[1270, 1480, 0],
			],
		},
		0.0606,
		[
			[0, 0],
			[70, 0.87],
			[90, 0.65],
			[130, 0.88],
			[210, 0.39],
			[250, 0.97],
			[340, 0.61],
			[360, 0.37],
			[400, 0.46],
			[430, 0.29],
			[690, 0.22],
			[770, 0.12],
			[790, 0.12],
			[800, 0],
		],
	),
	one_shot_noise(
		{ rate: 11_025, at: CLOSE_NOISE_AT },
		{
			seed: 20,
			spectrum: [
				[1480, 1720, -2.2],
				[1720, 2000, 0],
				[2000, 2320, -0.2],
			],
		},
		0.0799,
		[
			[0, 0],
			[20, 0.45],
			[50, 1],
			[180, 0.33],
			[220, 0.64],
			[250, 0.18],
			[280, 0.32],
			[320, 0.71],
			[390, 0.46],
			[410, 0.26],
			[480, 0.13],
			[790, 0.12],
			[800, 0],
		],
	),
	one_shot_noise(
		{ rate: 22_050, at: CLOSE_NOISE_AT },
		{
			seed: 21,
			spectrum: [
				[2320, 2700, -1.4],
				[2700, 3150, 0],
				[3150, 3700, -1.4],
			],
		},
		0.103,
		[
			[0, 0],
			[30, 0.63],
			[50, 1],
			[160, 0.46],
			[180, 0.31],
			[210, 0.9],
			[290, 0.69],
			[350, 0.48],
			[430, 0.33],
			[750, 0.14],
			[790, 0.11],
			[800, 0],
		],
	),
	one_shot_noise(
		{ rate: 22_050, at: CLOSE_NOISE_AT },
		{
			seed: 22,
			spectrum: [
				[3700, 4400, -0.7],
				[4400, 5300, 0],
				[5300, 6400, -1.2],
				[6400, 7700, -1.9],
			],
		},
		0.219,
		[
			[0, 0],
			[10, 0.34],
			[40, 1],
			[100, 0.78],
			[160, 0.57],
			[180, 0.35],
			[260, 0.52],
			[310, 0.27],
			[560, 0.1],
			[770, 0.05],
			[790, 0.034],
			[800, 0],
		],
	),
	one_shot_noise(
		{ rate: 44_100, at: CLOSE_NOISE_AT },
		{
			seed: 23,
			spectrum: [
				[7700, 9500, 0],
				[9500, 12_000, -5],
				[12_000, 15_500, -10.5],
			],
		},
		0.112,
		[
			[0, 0],
			[10, 0.23],
			[50, 1],
			[100, 0.71],
			[160, 0.62],
			[230, 0.42],
			[260, 0.31],
			[320, 0.24],
			[440, 0.13],
			[530, 0.059],
			[560, 0.032],
			[640, 0.027],
			[670, 0.015],
			[750, 0.0092],
			[790, 0.0077],
			[800, 0],
		],
	),
]

// SOUND 3's row chime: QB5_CHIP with the clip's spark (yuPnTSSbXBw, read in scratch s3, 2026-12-10).
// Its steady lines are one looped sample, so each is a cluster of that loop's harmonics that beats as
// it plays (the tremble): each line here is a looped grain sample of its cluster's measured pieces at
// that loop's length (QB5_LOOP_RATE, QB5_LOOP_BLOCKS), on the line's envelope at its power. Under them
// a buzz clicks once a period of its pitch, the crackle: a pulse sample (QB5_BUZZ) of 66 harmonics on
// the clip's pulse profile, on the clip's periodic level in 4400-6400 Hz, the noise there lowered by
// what it now carries.
const QB5_LOOP_RATE = 44_217
const QB5_LOOP_BLOCKS = 124
const QB5_CLUSTERS: ReadonlyArray<Spectrum> = [
	[
		[3458, 3496, -3.8],
		[3496, 3534, -5],
		[3534, 3572, 0],
		[3572, 3610, -12.9],
	],
	[
		[6909, 6947, -9.4],
		[6947, 6985, 0],
		[6985, 7024, -0.6],
		[7024, 7062, -2.4],
		[7062, 7100, -0.5],
		[7100, 7138, -5.6],
		[7138, 7176, -3.9],
	],
	[
		[10_373, 10_411, -10.7],
		[10_411, 10_449, -4.4],
		[10_449, 10_488, -5.2],
		[10_488, 10_526, -6.6],
		[10_526, 10_564, -6.3],
		[10_564, 10_602, -0.2],
		[10_602, 10_640, -1.3],
		[10_640, 10_679, 0],
		[10_679, 10_717, -0.8],
	],
	[
		[14_130, 14_168, -3.6],
		[14_168, 14_206, 0],
		[14_206, 14_244, -1.8],
		[14_244, 14_283, -10.1],
	],
]
// Each cluster's gain: its grain sample at the power of the sine it stands for.
const QB5_CLUSTER_GAINS = [0.431, 0.284, 0.33, 0.62]
// The loop's own pitch: one cycle a loop.
const QB5_LOOP_PITCH = QB5_LOOP_RATE / (QB5_LOOP_BLOCKS * 28)

// A cluster's pieces as the loop's harmonics in them, each at its piece's level.
function cluster_lines(spectrum: Spectrum): Array<Line> {
	return spectrum.flatMap(function piece([low, high, database]): Array<Line> {
		const first = Math.ceil(low / QB5_LOOP_PITCH)
		const count = Math.ceil(high / QB5_LOOP_PITCH) - first

		return Array.from({ length: count }, (_, index): Line => [first + index, amplitude(database)])
	})
}

// QB5_CHIP's steady line `index` (1-4) as its cluster; any other note as it is.
function fluttered(chip: ChipNote, index: number): ChipNote {
	const spectrum = QB5_CLUSTERS[index - 1]

	if (spectrum === undefined) return chip
	const harmonics = cluster_lines(spectrum)
	const instrument = { rate: QB5_LOOP_RATE, pitch: QB5_LOOP_PITCH, harmonics }
	const gain = QB5_CLUSTER_GAINS[index - 1] ?? 1

	return { note: { ...chip.note, instrument, gain, speed: [[0, 1]] }, blocks: QB5_LOOP_BLOCKS }
}

// QB5_CHIP's top noise (3150-6400 Hz) less the buzz the clip's 4400-6400 Hz is.
const QB5_TOP_NOISE = 8
const QB5_RESIDUAL: Spectrum = [
	[3150, 3700, 0],
	[3700, 4400, -5.6],
	[4400, 5300, -13.6],
	[5300, 6400, -17.5],
]

// The buzz's harmonic levels in dB by multiple of 110.25 Hz, the clip's pulse profile.
const QB5_BUZZ_SHAPE: ReadonlyArray<Knot> = [
	[1, 0],
	[10, 0],
	[12, -3],
	[18, -3],
	[20, 1.5],
	[31, 1.5],
	[33, -8],
	[40, -8],
	[42, -6],
	[50, -6],
	[52, -9],
	[58, -9],
	[60, -15],
	[66, -15],
]
const QB5_BUZZ_HARMONICS = 66
const QB5_BUZZ: ChipNote = {
	note: {
		instrument: {
			rate: 44_100,
			pitch: 110.25,
			pulse: 0.25,
			harmonics: Array.from({ length: QB5_BUZZ_HARMONICS }, function buzz_line(_, index): Line {
				return [index + 1, amplitude(level_at(QB5_BUZZ_SHAPE, index + 1))]
			}),
		},
		length: 1500,
		gain: 0.0035,
		at: QB5_NOISE_AT,
		envelope: [
			[0, 0],
			[15, 0.05],
			[30, 0.25],
			[60, 0.6],
			[80, 1],
			[100, 1],
			[150, 0.79],
			[200, 0.63],
			[250, 0.45],
			[300, 0.22],
			[350, 0.18],
			[400, 0.11],
			[450, 0.1],
			[500, 0.089],
			[550, 0.071],
			[600, 0.063],
			[650, 0.045],
			[700, 0.032],
			[800, 0.035],
			[900, 0.022],
			[1000, 0.014],
			[1100, 0.007],
			[1200, 0.0045],
			[1300, 0.0035],
			[1400, 0.0028],
			[1500, 0],
		],
	},
	blocks: 100,
}
const QB5_SPARK_CHIP: ReadonlyArray<ChipNote> = [
	...QB5_CHIP.map(function sparked(chip, index): ChipNote {
		const { grain } = chip.note.instrument

		if (index !== QB5_TOP_NOISE || grain === undefined) return fluttered(chip, index)
		const instrument = { ...chip.note.instrument, grain: { ...grain, spectrum: QB5_RESIDUAL } }

		return { ...chip, note: { ...chip.note, instrument } }
	}),
	QB5_BUZZ,
]

// SOUND 2's progress end: CLOSE_TOP_CHIP with the clip's whine clear (uTocTDcE0PY, read in scratch s3,
// 2026-12-10). The clip's whine is one falling tone that settles and holds (CLOSE_WHINE), an octave
// under it alongside until it settles (CLOSE_WHINE_UNDER), near the clip's loudest above 1000 Hz
// throughout; each a looped sine gliding on the tracked pitch and level ([ms, Hz, dB]), over the
// earlier chip's lines and noise.
type Track = ReadonlyArray<readonly [ms: number, hertz: number, database: number]>

const CLOSE_WHINE_GAIN = 0.03
const CLOSE_WHINE: Track = [
	[120, 3628, -60],
	[125, 3628, -14],
	[140, 3629, -13],
	[160, 3630, -15],
	[165, 3631, -18],
	[170, 3540, -19],
	[180, 3535, -16],
	[190, 3457, -9],
	[200, 3303, -3],
	[210, 3208, -1],
	[220, 3107, 0],
	[230, 2978, -2],
	[240, 2808, -2],
	[250, 2756, -1],
	[260, 2715, -1],
	[270, 2600, -1],
	[280, 2504, -1],
	[290, 2405, -2],
	[300, 2313, -4],
	[310, 2210, -3],
	[320, 2103, -3],
	[330, 2025, -2],
	[340, 1943, -3],
	[350, 1920, -4],
	[360, 1808, -3],
	[370, 1769, -3],
	[380, 1760, -4],
	[400, 1763, -6],
	[440, 1761, -10],
	[460, 1760, -13],
	[480, 1765, -16],
	[500, 1760, -18],
	[510, 1759, -19],
	[530, 1760, -60],
]
const CLOSE_WHINE_UNDER: Track = [
	[110, 1772, -60],
	[120, 1772, -13],
	[130, 1775, -12],
	[140, 1771, -16],
	[160, 1766, -15],
	[180, 1763, -14],
	[190, 1666, -8],
	[200, 1653, -3],
	[210, 1598, -1],
	[220, 1550, -2],
	[230, 1469, -3],
	[240, 1429, -1],
	[250, 1372, -1],
	[260, 1323, -2],
	[270, 1281, -2],
	[280, 1234, -3],
	[290, 1208, -3],
	[300, 1122, -4],
	[310, 1102, -2],
	[320, 1061, -3],
	[330, 1016, -3],
	[340, 985, -3],
	[350, 942, -5],
	[360, 876, -2],
	[375, 877, -60],
]

// A tracked tone as a looped sample of its harmonics (a sine by default) keyed on at its first ms,
// gliding on its pitch, on its level.
function glide_of(track: Track, harmonics: ReadonlyArray<Line> = [[1, 1]]): ChipNote {
	const first = track[0] ?? [0, 1, 0]
	const [at, pitch] = first
	const length = (track.at(-1) ?? first)[0] - at

	return {
		note: {
			instrument: { pitch, harmonics },
			at,
			length,
			gain: CLOSE_WHINE_GAIN,
			envelope: track.map(([ms, , database]): Knot => [ms - at, amplitude(database)]),
			speed: track.map(([ms, hertz]): Knot => [ms - at, hertz / pitch]),
		},
		blocks: 150,
	}
}

// CLOSE_TOP_CHIP's lines the whine now plays: its steps down the fall and its hold (3234, 1124 and
// 1818 Hz).
const CLOSE_WHINE_STEPS: ReadonlySet<number> = new Set([6, 9, 11])
const CLOSE_WHINE_CHIP: ReadonlyArray<ChipNote> = [
	...CLOSE_TOP_CHIP.filter(function whine_room(_chip, index): boolean {
		return !CLOSE_WHINE_STEPS.has(index)
	}),
	glide_of(CLOSE_WHINE),
	glide_of(CLOSE_WHINE_UNDER),
]

// SOUND 3's progress end, its highs clear: the clip's whine is one harmonic tone an octave under the
// whine's track, its lines at every multiple standing clear over the band around each (scratch s3
// `harm.ts`, 2026-12-10), where the plain glides left the noise layers there and an octave under
// off the series. One glide plays it, each multiple in dB re the whine's line as the clip has them
// along the fall.
const CLOSE_CLEAR_SERIES: ReadonlyArray<Fold> = [
	[1, -1],
	[2, 0],
	[3, -4.5],
	[4, -13],
	[5, -12],
	[6, -15],
	[7, -18],
	[8, -24],
	[9, -21],
	[10, -23],
]
const CLOSE_CLEAR_TONE: Track = CLOSE_WHINE.map(([ms, hertz, database]) => [
	ms,
	hertz / 2,
	database,
])

// The noise layers under those lines (CLOSE_TOP_CHIP's 2320-3700 and 3700-7700 Hz) were fitted to the
// clip's energy less the measured lines, so they held the harmonics' energy too: while the whine
// falls and holds they keep only the clip's floor between the lines, CLOSE_CLEAR_DROP under.
const CLOSE_CLEAR_LOW = 2320
const CLOSE_CLEAR_HIGH = 7700
const CLOSE_CLEAR_FROM = 200
const CLOSE_CLEAR_UNTIL = 510
const CLOSE_CLEAR_DROP = amplitude(-10)

function under_lines(chip: ChipNote): boolean {
	const low = chip.note.instrument.grain?.spectrum[0]?.[0] ?? 0

	return low >= CLOSE_CLEAR_LOW && low < CLOSE_CLEAR_HIGH
}

function while_whining(ms: number): boolean {
	return ms > CLOSE_CLEAR_FROM && ms < CLOSE_CLEAR_UNTIL
}

// A noise layer under the whine's lines, CLOSE_CLEAR_DROP quieter while it falls and holds.
function cleared(chip: ChipNote): ChipNote {
	if (!under_lines(chip)) return chip

	const knots = envelope_of(chip.note)
	const edges = [CLOSE_CLEAR_FROM, CLOSE_CLEAR_UNTIL].map((ms): Knot => [ms, level_at(knots, ms)])
	const dropped = knots.map(([ms, level]): Knot => [
		ms,
		while_whining(ms) ? level * CLOSE_CLEAR_DROP : level,
	])
	const envelope = [...dropped, ...edges].toSorted(([first], [second]) => first - second)

	return { ...chip, note: { ...chip.note, gain: 1, envelope } }
}

const CLOSE_CLEAR_CHIP: ReadonlyArray<ChipNote> = [
	...CLOSE_WHINE_CHIP.slice(0, -2).map((chip) => cleared(chip)),
	glide_of(
		CLOSE_CLEAR_TONE,
		CLOSE_CLEAR_SERIES.map(([multiple, database]): Line => [multiple, amplitude(database)]),
	),
]

// Each fitted cue's notes, keyed by the SOUND 1 data they replace.
type Fitted = ReadonlyMap<Measured | Source, ReadonlyArray<Note>>

// The fitted cues the user approved by ear (2026-12-09), for SOUND 1, both confirms alike.
const DECIDED: Fitted = new Map<Measured | Source, ReadonlyArray<Note>>([
	[CONFIRM_NEXT, CONFIRM_NOTES],
	[CONFIRM_LOCK, CONFIRM_NOTES],
	[RING, RING_NOTES],
	[COUNTDOWN, COUNTDOWN_NOTES],
])

// The fitted cues still waiting for the user's ear, for SOUND 2, 3 and 4 over SOUND 1: none while each
// candidate plays on the chip itself (CHIP_CANDIDATES).
const CANDIDATES: Fitted = new Map<Measured | Source, ReadonlyArray<Note>>()

// The cues played on the SPU itself (`run-board-sound-codec-spu.ts`) the user approved by ear, for
// every sound set, each with no measured or source data under it: the alert (2026-12-09); SOUND 3
// plays its experiment instead, the alert with its clip's grit (EXPERIMENT_ALERT).
const DECIDED_CHIPS = { ALERT: ALERT_CHIP }
const EXPERIMENT_ALERT = ALERT_GRIT_CHIP

// The cues played on the SPU itself, each keyed by the SOUND 1 data it replaces.
type ChipCues = ReadonlyMap<Measured | Source, ReadonlyArray<ChipNote>>

// The fitted cues played on the SPU itself (`run-board-sound-codec-spu.ts`), still waiting for the
// user's ear, for SOUND 2 and 3.
const SHARED_CHIPS: ChipCues = new Map<Measured | Source, ReadonlyArray<ChipNote>>([
	[OVER_WHINE, OVER_WHINE_CHIP],
	[WHINE, OPENING_WHINE_CHIP],
	[HISS, HISS_CHIP],
	[RING, RING_CHIP],
	[BANG, BANG_CHIP],
	[RADAR_CLEAR, RADAR_CLEAR_CHIP],
	[COUNTDOWN, COUNTDOWN_CHIP],
])

// SOUND 2: the shared chips and the cues fitted for it alone, the select (SELECT_BODY_CHIP), the
// confirm as the codec comes on (CONFIRM_CHIP), the row's chime (QB5_CHIP), the progress's end with
// its whine (CLOSE_WHINE_CHIP) and the confirm as the frequency locks with its ring-out as heard
// (CONFIRM_HEARD_CHIP), all but the chime SOUND 3's before (the user, 2026-12-10).
const CHIP_CANDIDATES: ChipCues = new Map([
	...SHARED_CHIPS,
	[SELECT, SELECT_BODY_CHIP],
	[CONFIRM_NEXT, CONFIRM_CHIP],
	[QB5, QB5_CHIP],
	[CLOSE_TOP, CLOSE_WHINE_CHIP],
	[CONFIRM_LOCK, CONFIRM_HEARD_CHIP],
])

// SOUND 3, the experiments: the shared chips with each experiment in place of the cue it tries — the
// shot with less data (SMALL_BANG_CHIP), the select (SELECT_RIP_CHIP) and the confirm as the codec
// comes on (CONFIRM_ON_RIP_CHIP) in the clean rips' coding, the row's chime with its spark
// (QB5_SPARK_CHIP), the progress's end with its whine as a harmonic tone (CLOSE_CLEAR_CHIP), the
// confirm as the frequency locks as the clean rip has it (CONFIRM_RIP_CHIP).
const CHIP_EXPERIMENTS: ChipCues = new Map([
	...SHARED_CHIPS,
	[BANG, SMALL_BANG_CHIP],
	[SELECT, SELECT_RIP_CHIP],
	[CONFIRM_NEXT, CONFIRM_ON_RIP_CHIP],
	[QB5, QB5_SPARK_CHIP],
	[CLOSE_TOP, CLOSE_CLEAR_CHIP],
	[CONFIRM_LOCK, CONFIRM_RIP_CHIP],
])

const run_board_sound_codec_instruments = {
	CANDIDATES,
	CHIP_CANDIDATES,
	CHIP_EXPERIMENTS,
	DECIDED,
	DECIDED_CHIPS,
	EXPERIMENT_ALERT,
}

export { run_board_sound_codec_instruments }
export type { ChipCues, Fitted }
