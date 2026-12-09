import { run_board_sound_click } from './run-board-sound-click'
import { run_board_sound_codec_calls } from './run-board-sound-codec-calls'
import { run_board_sound_codec_console, type Note } from './run-board-sound-codec-console'
import { run_board_sound_codec_console_map } from './run-board-sound-codec-console-map'
import { run_board_sound_codec_dial } from './run-board-sound-codec-dial'
import { run_board_sound_codec_items } from './run-board-sound-codec-items'
import type { Measured } from './run-board-sound-codec-measured'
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
const [OVER_FALL, OVER_HELD] = OVER_WHINE.voices
const { CONFIRM_NEXT } = run_board_sound_codec_source_confirm
const { SELECT } = run_board_sound_codec_dial
const { ENTER: RING, WHINE } = run_board_sound_codec_source_opening
const { COUNTDOWN } = run_board_sound_codec_items
const { HISS } = run_board_sound_codec_calls
const { measured_notes } = run_board_sound_codec_console_map
const { level_at, pitch_at } = run_board_sound_trace

// The game over's whine (syYug2rV1qQ 1.07-4.96 s): one 22.05 kHz sample of an inharmonic cluster, its top
// line 8783 Hz at the native speed, played ever slower to 4019 Hz, each partial's image above half the
// rate kept; the held voice a note of its own. No noise layer over the lines (a grain read as hiss, the
// user): the clip's noise under the lines is the sample's own, its loop's bed (`OVER_BED`), so it moves
// with the fall; over the lines' images the flat band (`OVER_SPARKLE_NOTE`). Every voice is cut at
// OVER_TOP, as the clip is. The fall warbles: the top line steps down to WARBLE_DIP of its pitch
// for a few ms at irregular short spacings, the same ratio on every partial, so the speed steps, not one
// partial.
const WARBLE_DIP = 0.933
const WARBLE_HELD: readonly [shortest: number, longest: number] = [6, 18]
const WARBLE_DIPPED: readonly [shortest: number, longest: number] = [4, 8]
const WARBLE_SEED = 29
const OVER_LENGTH = 3885

// The ms each warble step starts at, up to `end`: held and dipped in turn, each for a seeded length in its
// range.
function warble_steps(end: number): Array<number> {
	const random = run_board_sound_click.seeded(WARBLE_SEED)
	const steps: Array<number> = []

	for (let ms = 0; ms < end;) {
		const [shortest, longest] = steps.length % 2 === 0 ? WARBLE_HELD : WARBLE_DIPPED

		steps.push(ms)
		ms += shortest + Math.round(random() * (longest - shortest))
	}

	return steps
}

// `speed` with the whine's warble over its first `end` ms: each step a knot pair one ms apart, so its
// pitch jumps as the SPU's does on a new pitch.
function warbled(speed: ReadonlyArray<Knot>, end: number): Array<Knot> {
	return warble_steps(end).flatMap(function step(ms, index): Array<Knot> {
		const [from, to] = index % 2 === 0 ? [WARBLE_DIP, 1] : [1, WARBLE_DIP]
		const lead: Array<Knot> = ms > 0 ? [[ms - 1, pitch_at(speed, ms - 1) * from]] : []

		return [...lead, [ms, pitch_at(speed, ms) * to]]
	})
}

// The fall's level, flat over its first second as the clip's whole cue is there: the knots read there
// before dipped where the held voice's beats did, and the cue dipped under the clip.
const OVER_FALL_ENVELOPE: ReadonlyArray<Knot> = [
	[0, 0.0115],
	[15, 0.0363],
	[125, 0.038],
	[400, 0.037],
	[600, 0.038],
	[750, 0.041],
	[900, 0.04],
	[1015, 0.0427],
	[1070, 0.027],
	[1085, 0.0398],
	[1100, 0.027],
	[1125, 0.0217],
	[1165, 0.0216],
	[1185, 0.0333],
	[1245, 0.0232],
	[1280, 0.0315],
	[1325, 0.0177],
	[1335, 0.0264],
	[1355, 0.0302],
	[1390, 0.0225],
	[1405, 0.0284],
	[1435, 0.026],
	[1450, 0.0379],
	[1465, 0.0226],
	[1595, 0.0232],
	[1610, 0.0299],
	[1690, 0.0207],
	[1750, 0.0231],
	[1765, 0.0159],
	[1805, 0.0234],
	[1840, 0.0213],
	[1855, 0.0338],
	[1875, 0.0241],
	[1930, 0.0181],
	[2110, 0.0178],
	[2125, 0.026],
	[2140, 0.0177],
	[2155, 0.0229],
	[2200, 0.016],
	[2275, 0.0198],
	[2295, 0.0123],
	[2345, 0.0225],
	[2440, 0.0102],
	[2555, 0.0173],
	[2590, 0.0112],
	[2650, 0.0168],
	[2730, 0.00924],
	[2765, 0.0147],
	[2930, 0.00901],
	[3025, 0.0162],
	[3100, 0.00653],
	[3885, 0],
]
const OVER_HELD_ENVELOPE: ReadonlyArray<Knot> = [
	[0, 0.0168],
	[15, 0.0532],
	[630, 0.0468],
	[640, 0.0561],
	[660, 0.0336],
	[690, 0.06],
	[700, 0.052],
	[715, 0.0576],
	[725, 0.0363],
	[740, 0.0491],
	[760, 0.0375],
	[775, 0.06],
	[780, 0.06],
	[795, 0.0395],
	[810, 0.0494],
	[855, 0.0322],
	[870, 0.0538],
	[890, 0.0385],
	[925, 0.0544],
	[940, 0.0384],
	[955, 0.0477],
	[985, 0.034],
	[1010, 0.0487],
	[1030, 0.0396],
	[1060, 0.0642],
	[1075, 0.0344],
	[1110, 0.0402],
	[1125, 0.0248],
	[1150, 0.0564],
	[1165, 0.0387],
	[1180, 0.041],
	[1215, 0.018],
	[1240, 0.0497],
	[1260, 0.0322],
	[1315, 0.0258],
	[1340, 0.0508],
	[1355, 0.0242],
	[1370, 0.0369],
	[1410, 0.0272],
	[1435, 0.051],
	[1450, 0.0335],
	[1500, 0.0205],
	[1525, 0.0508],
	[1545, 0.0267],
	[1575, 0.0307],
	[1590, 0.0201],
	[1615, 0.0462],
	[1635, 0.024],
	[1690, 0.0209],
	[1710, 0.0416],
	[1730, 0.0243],
	[1760, 0.0288],
	[1780, 0.0158],
	[1805, 0.0395],
	[1820, 0.0231],
	[1855, 0.027],
	[1875, 0.0176],
	[1900, 0.0407],
	[1920, 0.0241],
	[1970, 0.0217],
	[1995, 0.0363],
	[2010, 0.0214],
	[2045, 0.0252],
	[2060, 0.014],
	[2085, 0.0343],
	[2100, 0.0192],
	[2125, 0.0124],
	[2155, 0.0163],
	[2175, 0.0343],
	[2205, 0.0135],
	[2250, 0.0179],
	[2275, 0.0331],
	[2290, 0.0206],
	[2300, 0.0285],
	[2340, 0.0175],
	[2365, 0.0311],
	[2400, 0.0194],
	[2465, 0.0259],
	[2525, 0.00972],
	[2550, 0.0299],
	[2565, 0.0168],
	[2620, 0.00869],
	[2645, 0.0274],
	[2685, 0.0122],
	[2770, 0.0219],
	[2810, 0.0102],
	[2830, 0.0204],
	[2900, 0.00676],
	[2925, 0.0167],
	[3000, 0.00631],
	[3115, 0.0151],
	[3180, 0.00516],
	[3205, 0.0128],
	[3275, 0.00345],
	[3300, 0.0109],
	[3885, 0],
]
// The whine's thickness (scratch fit, 2026-12-09): no reverb (the clip falls silent right after the cue)
// and no echo (the upper copy keeps its ratio while the delay an echo would need keeps growing), but a
// second fall OVER_UPPER above the first, steady through the fall, and a held voice of three equal lines
// a little apart with the comb of a looped sample (OVER_HELD_LINES, Hz and dB, read on the held part).
const OVER_UPPER: readonly [ratio: number, database: number] = [1.067, -6.8]
const OVER_HELD_PITCH = 3500.1
const OVER_HELD_LINES: ReadonlyArray<readonly [hz: number, database: number]> = [
	[3371.8, -8],
	[3382.3, -11],
	[3414.5, -11],
	[3425.3, -11],
	[3436, -13],
	[3446.5, -13],
	[3457.4, -9],
	[3478.8, 0],
	[3489.6, -6],
	[3500.1, -2],
	[3510.9, -9],
	[3521.6, -1],
	[3543.5, -12],
	[3564.2, -12],
]

function amplitude(database: number): number {
	return 10 ** (database / 20)
}

// `note` played `ratio` faster throughout, `database` quieter: the same sample keyed again.
function keyed_again(note: Note, ratio: number, database: number): Note {
	const speed = note.speed ?? [[0, 1]]

	return {
		...note,
		gain: note.gain * amplitude(database),
		speed: speed.map(function faster([ms, value]): Knot {
			return [ms, value * ratio]
		}),
	}
}

// The whine on the SPU (scratch fit `warp.ts`, `loop.ts`, 2026-12-09), each voice a looped sample: the
// fall's loop read off the clip in the sample's own time (its band under 500 Hz repeats every 1178
// samples at 22.05 kHz, r 0.44, whatever the speed), so OVER_FALL_LOOP whole blocks, the upper fall the
// same sample keyed again; the held voice's band repeats at a steady period (its lines whole multiples
// of one rate), OVER_HELD_LOOP the nearest whole blocks at the chip's rate. The coding error repeats
// with each loop.
const OVER_FALL_LOOP = 42
const OVER_HELD_LOOP = 148
const OVER_FALL_RATE = 22_050
const OVER_FALL_PITCH = 8782.8
// The fall sample's bed (scratch xup, 2026-12-09): the clip's loop is no clean cluster but
// carries every loop harmonic between its lines, what the clip reads as noise, read in the sample's own
// Hz (the clip's floor against the fall's speed). So each loop harmonic in a band at its level (a
// partial's amplitude in dB, the top line's 2) spread by a seeded Rayleigh draw, the lines and the bed
// listed in seeded order, so the sample's Schroeder phases fall on the bed at random, not as a chirp.
const OVER_BED: Spectrum = [
	[2000, 2500, -33.4],
	[2500, 3500, -28.4],
	[3500, 4000, -27.7],
	[4000, 5000, -24.9],
	[5000, 6000, -24.9],
	[6000, 7500, -21.5],
	[7500, 10_000, -23],
	[10_000, 11_025, -24.4],
]
const OVER_BED_SEED = 7
type Harmonic = readonly [multiple: number, level: number]
type Random = ReturnType<typeof run_board_sound_click.seeded>

// The loop harmonics `step` Hz apart in `bands` as multiples of `pitch`, each at its band's level
// spread by a Rayleigh draw of `random`.
function loop_bed(bands: Spectrum, step: number, pitch: number, random: Random): Array<Harmonic> {
	return bands.flatMap(function band([low, high, database]): Array<Harmonic> {
		const first = Math.ceil(low / step)

		return Array.from(
			{ length: Math.ceil(high / step) - first },
			function partial(_, index): Harmonic {
				return [
					((first + index) * step) / pitch,
					amplitude(database) * Math.sqrt(-Math.log(1 - random())),
				]
			},
		)
	})
}

// `items` in an order drawn from `random`.
function shuffled<Item>(items: ReadonlyArray<Item>, random: Random): Array<Item> {
	return items
		.map((item) => ({ item, key: random() }))
		.toSorted((left, right) => left.key - right.key)
		.map(({ item }) => item)
}

// The fall's lines with its loop's bed, in seeded order.
function bedded(lines: ReadonlyArray<Harmonic>): Array<Harmonic> {
	const random = run_board_sound_click.seeded(OVER_BED_SEED)
	const step = OVER_FALL_RATE / (OVER_FALL_LOOP * run_board_sound_codec_spu.BLOCK_SAMPLES)

	return shuffled([...lines, ...loop_bed(OVER_BED, step, OVER_FALL_PITCH, random)], random)
}

const OVER_FALL_NOTE: Note = {
	instrument: {
		rate: OVER_FALL_RATE,
		pitch: OVER_FALL_PITCH,
		harmonics: bedded([
			[0.08735, 0.0139],
			[0.17073, 0.0881],
			[0.18491, 0.0772],
			[0.20363, 0.174],
			[0.23596, 0.318],
			[0.24787, 0.319],
			[0.35678, 0.623],
			[0.46965, 0.935],
			[0.50312, 0.643],
			[1, 2],
		]),
		imaged: true,
	},
	length: OVER_LENGTH,
	gain: 1.4,
	envelope: OVER_FALL_ENVELOPE,
	speed: warbled(speed_of(OVER_FALL?.pitch ?? []), OVER_LENGTH),
}
const OVER_HELD_NOTE: Note = {
	instrument: {
		rate: 44_100,
		pitch: OVER_HELD_PITCH,
		harmonics: OVER_HELD_LINES.map(function line([hz, database]): readonly [number, number] {
			return [hz / OVER_HELD_PITCH, amplitude(database)]
		}),
	},
	length: OVER_LENGTH,
	gain: 1,
	envelope: OVER_HELD_ENVELOPE,
	at: OVER_HELD?.at ?? 0,
}
// The whine's sparkle: the clip's flat, non-periodic band over its lines' images, the chip's noise
// generator at its top clock (flat over the band, falling under it, far under the lines), fading as the
// clip's band does, faster than the cue.
const OVER_SPARKLE_NOTE: Note = {
	instrument: { pitch: 0, harmonics: [] },
	length: OVER_LENGTH,
	gain: 0.026,
	envelope: [
		[0, 0],
		[15, 1],
		[125, 1],
		[375, 0.89],
		[625, 0.79],
		[875, 0.63],
		[1125, 0.45],
		[1375, 0.4],
		[1625, 0.4],
		[1875, 0.32],
		[2125, 0.25],
		[2375, 0.22],
		[2625, 0.18],
		[2875, 0.16],
		[3125, 0.1],
		[3375, 0.079],
		[3625, 0.056],
		[3885, 0],
	],
}
// The clip's band top: its capture cuts every voice there, the sparkle's flat band most of all.
const OVER_TOP = 20_000
const OVER_WHINE_CHIP: ReadonlyArray<ChipNote> = [
	{ note: OVER_FALL_NOTE, blocks: OVER_FALL_LOOP, top: OVER_TOP },
	{ note: keyed_again(OVER_FALL_NOTE, ...OVER_UPPER), blocks: OVER_FALL_LOOP, top: OVER_TOP },
	{ note: OVER_HELD_NOTE, blocks: OVER_HELD_LOOP, top: OVER_TOP },
	{ note: OVER_SPARKLE_NOTE, blocks: 0, noise: { shift: 15, step: 4 }, top: OVER_TOP },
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

// The voice's pitch knots as speeds of a sample at `pitch`, in the cue's ms.
function speed_from(pitch: ReadonlyArray<Knot>, at: number, native: number): Array<Knot> {
	return pitch.map(([ms, hz]) => [ms + at, hz / native])
}

const WHINE_SPEED = speed_from(WHINE_VOICE?.pitch ?? [], WHINE_VOICE?.at ?? 0, WHINE_PITCH)
const WHINE_TAIL_ENVELOPE: ReadonlyArray<Knot> = [
	[185, 0],
	[200, 0.09],
	[370, 0.09],
	[385, 0.092],
	[540, 0.075],
	[575, 0.057],
	[610, 0.045],
	[670, 0.044],
	[705, 0.038],
	[785, 0.033],
	[840, 0.025],
	[955, 0.008],
	[995, 0.007],
	[1100, 0.005],
	[WHINE_LENGTH, 0],
]

function whine_note(
	harmonics: ReadonlyArray<readonly [number, number]>,
	gain: number,
	envelope: ReadonlyArray<Knot>,
): Note {
	const instrument = { rate: 44_100, pitch: WHINE_PITCH, harmonics }

	return { instrument, length: WHINE_LENGTH, gain, envelope, speed: WHINE_SPEED }
}

const WHINE_GLIDE_NOTE = whine_note(
	[
		[1, 0.1],
		[2, 0.2],
		[3, 0.733],
		[4, 0.403],
		[5, 0.366],
		[6, 0.315],
		[7, 0.205],
		[8, 0.139],
		[9, 0.205],
		[10, 0.125],
	],
	1,
	[
		[0, 0],
		[15, 0],
		[20, 0.02],
		[25, 0.085],
		[32, 0.41],
		[35, 0.7],
		[40, 0.25],
		[45, 1],
		[80, 0.84],
		[105, 0.74],
		[110, 0.87],
		[120, 0.66],
		[130, 0.8],
		[135, 0.65],
		[185, 0.546],
		[200, 0],
	],
)
const WHINE_BRIGHT_NOTE = whine_note(
	[
		[1, 0.075],
		[2, 0.055],
		[3, 0.338],
		[4, 0.271],
		[5, 0.142],
		[6, 0.765],
		[7, 0.465],
		[8, 0.075],
		[9, 0.086],
	],
	1,
	[
		[185, 0],
		[200, 0.52],
		[310, 0.286],
		[365, 0.211],
		[370, 0.141],
		[385, 0],
	],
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
)
// The glide's upper partials (h12-h17), keyed in where the clip's band brightens, mid-glide (scratch xup
// `spec.ts`, 2026-12-09).
const WHINE_UPPER_NOTE = whine_note(
	[
		[12, 1],
		[13, 0.9],
		[14, 0.8],
		[15, 0.7],
		[16, 0.6],
		[17, 0.5],
	],
	0.03,
	[
		[80, 0],
		[90, 1],
		[130, 1],
		[140, 0],
	],
)
// The clip's band top: its capture cuts the whine there, its 11-12 kHz band already near empty
// (scratch xup `floor.ts`, 2026-12-09).
const WHINE_TOP = 11_000
const OPENING_WHINE_CHIP: ReadonlyArray<ChipNote> = [
	WHINE_GLIDE_NOTE,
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
		[1500, 4000, -0.7],
		[4000, 7000, -3.3],
		[7000, 8250, -4.9],
		[8250, 10_000, -7.7],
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

// The select's tone, through the whole cue as the clip's: low under its short loud ping (a short burst as the
// clip's, not a ramp), then held low as it glides down, a short lift before its end. Outside the ping its third harmonic stands near the
// fundamental (the clip's line there, its brightness); in the ping it is near-sine with the clip's two
// side lines and its second harmonic at the clip's level. After the ping the pitch steps down to the
// clip's lower pitch at once, not a glide.
const SELECT_THIRD = 0.55
const SELECT_THIRD_IN_PING = 0.03
const SELECT_TONE: Note = {
	instrument: {
		rate: 22_050,
		pitch: 1767,
		harmonics: [
			[1, 1],
			[0.914, 0.12],
			[1.075, 0.16],
			[2, 0.08],
			[
				3,
				[
					[0, SELECT_THIRD],
					[74, SELECT_THIRD],
					[76, SELECT_THIRD_IN_PING],
					[85, SELECT_THIRD_IN_PING],
					[87, SELECT_THIRD],
				],
			],
		],
	},
	length: 220,
	gain: 1,
	envelope: [
		[0, 0],
		[25, 0],
		[45, 0.05],
		[62, 0.05],
		[67, 0.02],
		[75.5, 0.02],
		[76.5, 1],
		[85.5, 1],
		[87, 0.045],
		[193, 0.045],
		[197, 0.2],
		[204, 0.2],
		[208, 0.03],
		[215, 0],
	],
	speed: [
		[0, 1],
		[100, 1],
		[105, 0.98],
		[215, 0.975],
	],
}

// The dial's select (1gaEOHXsamo 6.21-6.48 s), read by ear-relevant parts, not one energy-weighted
// recipe: the tone (`SELECT_TONE`) and under it the clip's event-locked grain, swelling with the tone
// to the ping and held under the tone after it, never alone. The tone is plain, not imaged: an image of
// its third harmonic is not in the clip. The grain is at the clip's level per band and never over it
// (the user asked its noise down, heard as noise when the hiss stood alone before the ping; the clip is
// the ceiling), its edges at order 16 as the clip's bands fall steeply. A candidate.
const SELECT_NOTES: ReadonlyArray<Note> = [
	{
		instrument: {
			pitch: 0,
			harmonics: [],
			grain: {
				spectrum: [
					[20, 300, -6],
					[300, 1000, 1],
					[1000, 2000, -4],
					[2000, 3000, 3],
					[3000, 4000, -1],
					[4000, 5000, -3],
					[5000, 6000, 0],
					[6000, 7000, -12],
					[7000, 8000, -28],
					[8000, 9000, -53],
					[9000, 10_000, -35],
					[10_000, 12_000, -56],
					[12_000, 13_000, -36],
					[13_000, 15_000, -46],
					[15_000, 17_000, -26],
					[17_000, 20_000, -35],
					[20_000, 22_000, -40],
				],
				level: 0.47,
				seed: 13,
				order: 16,
			},
		},
		length: 230,
		gain: 1,
		envelope: [
			[0, 0],
			[15, 0.03],
			[30, 0.15],
			[45, 0.3],
			[60, 0.55],
			[68, 0.45],
			[75, 0.45],
			[76, 0.9],
			[86, 0.9],
			[89, 0.4],
			[100, 0.36],
			[128, 0.36],
			[140, 0.45],
			[198, 0.45],
			[203, 0.35],
			[208, 0.05],
			[215, 0],
		],
	},
	SELECT_TONE,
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

// The ring on the SPU: the decided notes' samples looped whole (RING_LOOP blocks at 16 kHz), clean of
// the grain (the clip's noise taken as the capture's), each edge cut to RING_EDGE ms as the clip's
// notes key on and off (the decided envelopes, knotted at 15% of their peak, rise and fall slower).
const RING_LOOP = 100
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

// The ring as pEarkcns2rk (0.32 s) has it, refitted on the SPU (2026-12-09): its noise the samples' own
// ADPCM coding error, the encoder feeding back its last three rounding errors by RING_FEEDBACK so the
// error is lifted under 3 kHz and lowered over 4-10 kHz, as the clip's floor is; its lines smeared as the
// clip's are, the game writing each note's pitch register a random RING_DRIFT about its speed every
// RING_DRIFT_MS; each note keyed on at its RING_ONSETS without a lead-in; the clip's short drop-outs and
// swells (`RING_GAPS`) carved into both notes; the release lifted (RING_TAIL_LIFT), held and cut at the
// clip's end (`RING_TAIL`).
const RING_FEEDBACK: ReadonlyArray<number> = [-1, -0.2, 0.2]
const RING_DRIFT = 0.006
const RING_DRIFT_MS = 80
const RING_DRIFT_SEED = 11
// Each note's key-on: knots in ms and their share of the note's level at the last.
const RING_ONSETS: ReadonlyArray<ReadonlyArray<Knot>> = [
	[
		[20, 0],
		[22, 0.009],
		[23.5, 0.012],
		[24.2, 0.04],
		[27.8, 0.04],
		[29.8, 1],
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
	[164, 173, -8],
	[203, 213, -9],
	[303, 314, -6],
	[375, 383, -7],
	[797, 808, -8],
	[840, 880, -3.5],
	[1165, 1175, -14],
	[1445, 1480, 4],
	[1800, 1810, -10],
	[1830, 1870, 4],
	[1904, 1910, -9],
	[1940, 1952, -9],
	[1962, 1975, -3],
	[2010, 2030, -4],
	[2100, 2125, 2.5],
	[2125, 2163, 3.5],
	[2200, 2240, 2.5],
	[2410, 2430, -4],
	[2485, 2500, -2.5],
	[2515, 2539, -5],
	[2539, 2546, -10],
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

const RING_CHIP: ReadonlyArray<ChipNote> = RING_NOTES.map(function looped(note, index): ChipNote {
	const { pitch, harmonics } = note.instrument
	const instrument = { rate: 16_000, pitch, harmonics, imaged: true }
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

// Each fitted cue's notes, keyed by the SOUND 1 data they replace.
type Fitted = ReadonlyMap<Measured | Source, ReadonlyArray<Note>>

// The fitted cues the user approved by ear (2026-12-09), for SOUND 1.
const DECIDED: Fitted = new Map<Measured | Source, ReadonlyArray<Note>>([
	[CONFIRM_NEXT, CONFIRM_NOTES],
	[RING, RING_NOTES],
	[COUNTDOWN, COUNTDOWN_NOTES],
])

// The fitted cues still waiting for the user's ear, for SOUND 2 and 3 over SOUND 1.
const CANDIDATES: Fitted = new Map<Measured | Source, ReadonlyArray<Note>>([[SELECT, SELECT_NOTES]])

// The cues played on the SPU itself (`run-board-sound-codec-spu.ts`) the user approved by ear, for
// every sound set, each with no measured or source data under it: the alert (2026-12-09).
const DECIDED_CHIPS = { ALERT: ALERT_CHIP }

// The fitted cues played on the SPU itself (`run-board-sound-codec-spu.ts`), still waiting for the
// user's ear, for SOUND 2 and 3.
const CHIP_CANDIDATES: ReadonlyMap<Measured | Source, ReadonlyArray<ChipNote>> = new Map<
	Measured | Source,
	ReadonlyArray<ChipNote>
>([
	[OVER_WHINE, OVER_WHINE_CHIP],
	[WHINE, OPENING_WHINE_CHIP],
	[HISS, HISS_CHIP],
	[RING, RING_CHIP],
])

const run_board_sound_codec_instruments = { CANDIDATES, CHIP_CANDIDATES, DECIDED, DECIDED_CHIPS }

export { run_board_sound_codec_instruments }
export type { Fitted }
