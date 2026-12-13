import { run_board_sound_click } from './run-board-sound-click'
import { run_board_sound_codec_console, type Note } from './run-board-sound-codec-console'
import {
	run_board_sound_codec_instruments_common,
	type Line,
} from './run-board-sound-codec-instruments-common'
import type { ChipNote } from './run-board-sound-codec-spu'
import type { Spectrum } from './run-board-sound-flux-body'
import { run_board_sound_trace, type Knot } from './run-board-sound-trace'

// The codec's CALL cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { envelope_of } = run_board_sound_codec_console
const { level_at } = run_board_sound_trace
const { amplitude } = run_board_sound_codec_instruments_common
// The clip's values the fitted cue still reads: the call's ring's noise bands (its source model,
// pEarkcns2rk 0.33-3.14 s).
const RING_NOISE_SPECTRUM: Spectrum = [
	[20, 300, -9],
	[300, 1000, -14],
	[1000, 2000, 0],
	[2000, 3000, 0],
	[3000, 4000, -18],
	[4000, 5000, -7],
	[5000, 6000, -51],
	[6000, 7000, -57],
	[9000, 10_000, -56],
	[10_000, 11_000, -44],
	[11_000, 12_000, -25],
	[12_000, 13_000, -54],
	[13_000, 14_000, -41],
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

function ring_note(
	pitch: number,
	harmonics: ReadonlyArray<readonly [number, number]>,
	envelope: ReadonlyArray<Knot>,
	seed: number,
): Note {
	const grain = { spectrum: RING_NOISE_SPECTRUM, level: 0.4, seed }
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

const run_board_sound_codec_cue_call = { RING_CHIP }

export { run_board_sound_codec_cue_call }
