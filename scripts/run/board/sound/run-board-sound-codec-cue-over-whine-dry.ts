import { run_board_sound_click } from './run-board-sound-click'
import type { Note } from './run-board-sound-codec-console'
import { run_board_sound_codec_console_map } from './run-board-sound-codec-console-map'
import {
	run_board_sound_codec_instruments_common,
	type Line,
} from './run-board-sound-codec-instruments-common'
import { run_board_sound_codec_spu, type ChipNote } from './run-board-sound-codec-spu'
import type { Knot } from './run-board-sound-trace'

// The codec's OVER_WHINE_DRY cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { speed_of } = run_board_sound_codec_console_map
const { amplitude } = run_board_sound_codec_instruments_common
// The clip's value the fitted cue still reads: the game over's held whine's start (its source model's
// second voice, syYug2rV1qQ).
const OVER_HELD_AT = 5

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
const OVER_HELD_RATE = 44_100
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
type Random = ReturnType<typeof run_board_sound_click.seeded>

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
		rate: OVER_HELD_RATE,
		pitch: OVER_HELD_PITCH,
		harmonics: OVER_HELD_LINES.map(function line([hz, database]): Line {
			return [hz / OVER_HELD_PITCH, amplitude(database)]
		}),
	},
	length: OVER_LENGTH,
	gain: OVER_HELD_GAIN,
	envelope: OVER_LEVEL,
	at: OVER_HELD_AT,
}

// The two voices as `fall` and `held` play them, each looped and cut as the clip is.
function over_chip(fall: Note, held: Note): ReadonlyArray<ChipNote> {
	return [
		{ note: fall, blocks: OVER_FALL_LOOP, top: OVER_TOP },
		{ note: held, blocks: OVER_HELD_LOOP, top: OVER_TOP },
	]
}

// The game over's whine dry (the user's plan, 2026-12-12): the approved chip (`over_chip` of
// OVER_FALL_NOTE and OVER_HELD_NOTE; S3 of it set into S1 on the user's order, 2026-12-12, so no set
// plays it any more) with its lines' beat brought
// down to the clip's. Each voice is one looped sample, so lines one loop harmonic apart beat at the
// loop's rate, 10.6 Hz on the held voice and 13-17 Hz on the fall over its first second: of its level's
// wobble the approved chip has 18% at 8-16 Hz, the clip (syYug2rV1qQ) 6% (scratch beat fit, 2026-12-12). The
// fall's odd loop harmonics OVER_DRY_ODD under its even ones, the voice raised back to its power; the
// held voice's lines on even loop harmonics silent, kept in its list so the rest keep their phases. Its
// pitch track, length and level stay the approved chip's: the clip carries no room (its two channels
// are one, its loop's repeats differ from its first loop on and no more later, and its end falls as
// the approved level does). What keeps its loop from repeating is the source's: the fall played
// on two voices, the second OVER_DRY_DETUNE faster, the voice's power shared evenly, so its loop
// repeats with the clip's share left over, more so the higher the band (scratch source study
// `ow-src/disc.ts`, `ow-src/model.ts`, 2026-12-12).
const OVER_DRY_ODD = amplitude(-5)
const OVER_DRY_KEEP = Math.sqrt(2 / (1 + OVER_DRY_ODD * OVER_DRY_ODD))
const OVER_DRY_DETUNE = 1.01
const OVER_DRY_SHARE = Math.SQRT1_2

function is_odd(index: number): boolean {
	return index % 2 === 1
}

// The fall's lines with its odd loop harmonics OVER_DRY_ODD under the even ones, at the voice's power.
function dry_fall_lines(): Array<Line> {
	return over_fall_lines().map(function dry([multiple, level]): Line {
		const is_odd_harmonic = is_odd(Math.round(multiple / OVER_STEP))

		return [multiple, level * OVER_DRY_KEEP * (is_odd_harmonic ? OVER_DRY_ODD : 1)]
	})
}

// The held voice's lines, those on even harmonics of its loop silent.
function dry_held_lines(): Array<Line> {
	const loop_samples = OVER_HELD_LOOP * run_board_sound_codec_spu.BLOCK_SAMPLES

	return OVER_HELD_LINES.map(function dry([hz, database]): Line {
		const is_odd_harmonic = is_odd(Math.round((hz * loop_samples) / OVER_HELD_RATE))

		return [hz / OVER_HELD_PITCH, is_odd_harmonic ? amplitude(database) : 0]
	})
}

const OVER_DRY_FALL: Note = {
	...OVER_FALL_NOTE,
	instrument: { ...OVER_FALL_NOTE.instrument, harmonics: dry_fall_lines() },
	gain: OVER_FALL_GAIN * OVER_DRY_SHARE,
}

// The dry fall's second voice: its speed OVER_DRY_DETUNE times the first's.
const OVER_DRY_TWIN: Note = {
	...OVER_DRY_FALL,
	speed: speed_of(OVER_FALL_PITCH).map(function detuned([ms, speed]): Knot {
		return [ms, speed * OVER_DRY_DETUNE]
	}),
}

const OVER_DRY_CHIP: ReadonlyArray<ChipNote> = [
	...over_chip(OVER_DRY_FALL, {
		...OVER_HELD_NOTE,
		instrument: { ...OVER_HELD_NOTE.instrument, harmonics: dry_held_lines() },
	}),
	{ note: OVER_DRY_TWIN, blocks: OVER_FALL_LOOP, top: OVER_TOP },
]

const run_board_sound_codec_cue_over_whine_dry = { OVER_DRY_CHIP }

export { run_board_sound_codec_cue_over_whine_dry }
