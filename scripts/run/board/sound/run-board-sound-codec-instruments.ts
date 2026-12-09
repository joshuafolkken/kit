import { run_board_sound_click } from './run-board-sound-click'
import type { Note } from './run-board-sound-codec-console'
import { run_board_sound_codec_console_map } from './run-board-sound-codec-console-map'
import { run_board_sound_codec_dial } from './run-board-sound-codec-dial'
import { run_board_sound_codec_items } from './run-board-sound-codec-items'
import type { Measured } from './run-board-sound-codec-measured'
import type { Source } from './run-board-sound-codec-source'
import { run_board_sound_codec_source_confirm } from './run-board-sound-codec-source-confirm'
import { run_board_sound_codec_source_opening } from './run-board-sound-codec-source-opening'
import { run_board_sound_codec_source_over } from './run-board-sound-codec-source-over'
import type { Spectrum } from './run-board-sound-flux-body'
import { run_board_sound_trace, type Knot } from './run-board-sound-trace'

// The codec cues fitted as console instruments (`run-board-sound-codec-console.ts`), the PS1 SPU way:
// each instrument measured once from its cleanest clip as one sample (its harmonic recipe at its
// native rate, its event-locked grain), each cue that instrument keyed on as a note (a speed, a glide,
// an envelope, a length). Read in scratch codec-fit (2026-12-09): a recipe is each partial's
// energy-weighted RMS share of the partials' summed amplitude along the clip, so the timbre stays one
// sample's while the note glides; an envelope is that summed amplitude, its knots kept where a straight
// line misses by over 8% of its peak on linear amplitude. Keyed by the SOUND 1 data each one replaces,
// so SOUND 3 plays the fitted notes where a cue has them and the mechanical mapping
// (`run-board-sound-codec-console-map.ts`) elsewhere. Computed, never recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { speed_of } = run_board_sound_codec_console_map
const { OVER_WHINE } = run_board_sound_codec_source_over
const [OVER_FALL, OVER_HELD] = OVER_WHINE.voices
const { CONFIRM_NEXT } = run_board_sound_codec_source_confirm
const { SELECT } = run_board_sound_codec_dial
const { ENTER: RING } = run_board_sound_codec_source_opening
const { ALERT, COUNTDOWN, DROP } = run_board_sound_codec_items
const { measured_notes } = run_board_sound_codec_console_map
const { pitch_at } = run_board_sound_trace

// The game over's whine (syYug2rV1qQ 1.07-4.96 s): one 22.05 kHz sample of an inharmonic cluster, its top
// line 8783 Hz at the native speed, played ever slower to 4019 Hz, each partial's image above half the
// rate kept; the held voice a note of its own. No grain: the clip's upper bands are mostly
// lines, and a noise grain there read as hiss, never the clip's clear sparkle (the user). The sparkle is
// the fall's warble: the top line steps down to WARBLE_DIP of its pitch for a few ms at irregular short
// spacings, the same ratio on every partial, so the speed steps, not one partial.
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

const OVER_FALL_ENVELOPE: ReadonlyArray<Knot> = [
	[0, 0.00317],
	[20, 0.00627],
	[60, 0.0363],
	[125, 0.0423],
	[155, 0.0336],
	[190, 0.0431],
	[210, 0.0295],
	[235, 0.0537],
	[265, 0.0322],
	[280, 0.0407],
	[295, 0.0353],
	[315, 0.0418],
	[345, 0.0325],
	[355, 0.0382],
	[380, 0.0324],
	[410, 0.0363],
	[445, 0.0267],
	[470, 0.0388],
	[495, 0.0267],
	[510, 0.0372],
	[530, 0.0332],
	[550, 0.0422],
	[595, 0.031],
	[605, 0.0393],
	[630, 0.0383],
	[645, 0.0475],
	[660, 0.0337],
	[670, 0.0373],
	[685, 0.0555],
	[700, 0.0455],
	[715, 0.0488],
	[730, 0.0315],
	[765, 0.0379],
	[780, 0.0531],
	[795, 0.0354],
	[810, 0.0463],
	[830, 0.027],
	[840, 0.037],
	[860, 0.0376],
	[875, 0.0495],
	[895, 0.0355],
	[920, 0.0455],
	[940, 0.04],
	[955, 0.0462],
	[985, 0.0326],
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
	[0, 0.00221],
	[15, 0.0125],
	[35, 0.0532],
	[45, 0.0394],
	[60, 0.0465],
	[100, 0.0293],
	[120, 0.0688],
	[140, 0.0431],
	[175, 0.0497],
	[190, 0.0377],
	[195, 0.039],
	[205, 0.0672],
	[215, 0.0793],
	[235, 0.0447],
	[260, 0.0482],
	[285, 0.0287],
	[310, 0.0776],
	[330, 0.0414],
	[360, 0.05],
	[380, 0.0234],
	[400, 0.0683],
	[420, 0.0383],
	[455, 0.0473],
	[470, 0.0267],
	[495, 0.0738],
	[515, 0.0413],
	[550, 0.0498],
	[565, 0.0199],
	[590, 0.0625],
	[605, 0.046],
	[620, 0.0599],
	[630, 0.0468],
	[640, 0.0561],
	[660, 0.0336],
	[690, 0.0814],
	[700, 0.0624],
	[715, 0.0576],
	[725, 0.0363],
	[740, 0.0491],
	[760, 0.0375],
	[775, 0.0797],
	[780, 0.0835],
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

const OVER_FALL_NOTE: Note = {
	instrument: {
		rate: 22_050,
		pitch: 8782.8,
		harmonics: [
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
		],
		imaged: true,
	},
	length: OVER_LENGTH,
	gain: 1,
	envelope: OVER_FALL_ENVELOPE,
	speed: warbled(speed_of(OVER_FALL?.pitch ?? []), OVER_LENGTH),
}
const OVER_WHINE_NOTES: ReadonlyArray<Note> = [
	OVER_FALL_NOTE,
	keyed_again(OVER_FALL_NOTE, ...OVER_UPPER),
	{
		instrument: {
			pitch: OVER_HELD_PITCH,
			harmonics: OVER_HELD_LINES.map(function line([hz, database]): readonly [number, number] {
				return [hz / OVER_HELD_PITCH, amplitude(database)]
			}),
		},
		length: OVER_LENGTH,
		gain: 1,
		envelope: OVER_HELD_ENVELOPE,
		at: OVER_HELD?.at ?? 0,
	},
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

// The dial's select (1gaEOHXsamo 6.21-6.48 s), read by ear-relevant parts, not one energy-weighted
// recipe: a flat 1-6 kHz hiss swelling in, held, cut short with a short tail (the clip's main energy),
// and over it a short bright ping of 1770 Hz with its two close partials at 22.05 kHz, imaged, gliding
// down, with a faint tone through the body. The earlier single sustained sine stretched the ping over
// the whole cue and lost the hiss: the user heard it as unlike the clip. The hiss sits as far under the
// ping as SOUND 2's body sits under its peak: louder, the user heard it as noise. SOUND 3 only: SOUND 2
// keeps SOUND 1's measured select until this one is heard.
const SELECT_NOTES: ReadonlyArray<Note> = [
	{
		instrument: {
			pitch: 0,
			harmonics: [],
			grain: {
				spectrum: [
					[300, 1000, -11],
					[1000, 2000, -5],
					[2000, 3000, -2],
					[3000, 4000, 0],
					[4000, 5000, -2],
					[5000, 6000, -5],
					[6000, 7000, -16],
					[7000, 8000, -27],
				],
				level: 0.1,
				seed: 13,
			},
		},
		length: 245,
		gain: 1,
		envelope: [
			[0, 0],
			[10, 0.005],
			[20, 0.022],
			[25, 0.1],
			[30, 0.22],
			[35, 0.4],
			[40, 0.63],
			[45, 0.8],
			[50, 0.9],
			[60, 1],
			[208, 1],
			[213, 0.3],
			[216, 0.06],
			[225, 0.045],
			[235, 0.016],
			[245, 0],
		],
	},
	{
		instrument: {
			rate: 22_050,
			pitch: 1770,
			harmonics: [
				[1, 1],
				[1.078, 0.2],
				[1.141, 0.16],
				[2, 0.05],
				[3, 0.1],
			],
			imaged: true,
		},
		length: 220,
		gain: 1,
		envelope: [
			[0, 0],
			[79, 0],
			[83, 1],
			[91, 1],
			[95, 0.05],
			[200, 0.05],
			[203, 0.16],
			[210, 0.16],
			[213, 0.03],
			[220, 0],
		],
		speed: [
			[0, 1.006],
			[91, 1.006],
			[95, 1],
			[130, 0.977],
			[215, 0.985],
		],
	},
]

// The call's ring (BaL2ZnuNihM 0.26-3.10 s): two samples at a 16 kHz rate, imaged, 1178.5 and 1485 Hz
// with harmonics 1-4, trading as two notes, each with the ring's event-locked grain (the S1 model's noise
// spectrum). Envelopes knotted at 15% of their peak. Render miss 2.1 dB against the clip (the source
// model's 2.7), top 14.8 kHz against the clip's 13.7. SOUND 3 only: not clearly better.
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

// The alert (NdCffJmuX0A 24.18-25.00 s): its struck chord as one 22.05 kHz sample, imaged, the 24 lines
// of the clip's mean spectrum 600 Hz-11 kHz as multiples of the lowest (660.5 Hz), with the measured
// alert's noise as grain. Render miss 8.3 dB over the clip's music (the measured lines', read off another
// clip, 12.9), top 20.5 kHz. SOUND 3 only: the music under the clip keeps the fit from reading clearly
// better.
const ALERT_NOTES: ReadonlyArray<Note> = [
	{
		instrument: {
			rate: 22_050,
			pitch: 660.5,
			harmonics: [
				[1, 0.249],
				[1.1906, 1],
				[1.4115, 0.69],
				[2, 0.533],
				[2.3735, 0.688],
				[2.8223, 0.554],
				[3.0041, 0.201],
				[3.3581, 0.54],
				[3.5671, 0.798],
				[3.9941, 0.985],
				[4.2399, 0.733],
				[4.7467, 0.829],
				[4.9945, 0.327],
				[5.6447, 0.466],
				[5.972, 0.47],
				[7.0552, 0.51],
				[7.1149, 0.489],
				[7.9969, 0.144],
				[8.3456, 0.229],
				[8.4852, 0.297],
				[8.9966, 0.148],
				[10.719, 0.296],
				[11.308, 0.285],
				[12.733, 0.225],
			],
			imaged: true,
			grain: { spectrum: ALERT.noise.spectrum, level: 0.3, seed: 7 },
		},
		length: 815,
		gain: 1,
		envelope: [
			[0, 0.000217],
			[55, 0.00184],
			[90, 0.0171],
			[125, 0.015],
			[145, 0.0339],
			[205, 0.0465],
			[255, 0.0378],
			[280, 0.0431],
			[300, 0.0381],
			[350, 0.0497],
			[390, 0.0381],
			[410, 0.0438],
			[510, 0.0209],
			[530, 0.0246],
			[605, 0.0102],
			[815, 0],
		],
	},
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

// Putting an item down (GtivnpsI3R8 1.26-2.36 s): one 22.05 kHz sample of 494.2 Hz's harmonics 2, 3, 4,
// 6, 8 and 9, imaged, each entering in turn (its level moving along the sample), over the measured
// rumble. The clip's lines stop at 7.2 kHz; the images of the sample's harmonics carry it to 20.1 kHz.
// Render miss 4.9 dB against the clip (the measured lines' 7.0, top 13.5 kHz).
const DROP_NOTES: ReadonlyArray<Note> = [
	{
		instrument: {
			rate: 22_050,
			pitch: 494.2,
			harmonics: [
				[
					2,
					[
						[0, 0],
						[230, 0],
						[235, 1.18],
						[240, 1.47],
						[280, 1.49],
						[310, 1.43],
						[320, 0.311],
						[330, 0.0482],
						[375, 0.613],
						[395, 0.174],
						[420, 0.109],
						[445, 0.861],
						[470, 0.797],
						[495, 0.327],
						[520, 0.492],
						[555, 0.17],
						[670, 0.166],
						[740, 0.819],
						[860, 0.135],
						[885, 0.706],
						[915, 0.514],
						[930, 0.69],
						[955, 0.28],
						[975, 0.702],
						[1005, 0.891],
						[1025, 0.862],
						[1030, 0],
					],
				],
				[
					3,
					[
						[0, 0],
						[230, 0],
						[235, 0.305],
						[240, 0],
						[300, 0.0118],
						[310, 0.418],
						[315, 1.15],
						[320, 1.48],
						[330, 1.51],
						[370, 1.37],
						[380, 0.327],
						[390, 0.121],
						[500, 0.746],
						[555, 0.116],
						[600, 0.687],
						[625, 0.416],
						[655, 0.502],
						[670, 0.207],
						[685, 0.514],
						[725, 0.739],
						[745, 0.353],
						[765, 0.941],
						[785, 1.09],
						[805, 0.71],
						[835, 0.543],
						[860, 0.792],
						[890, 0.401],
						[915, 0.715],
						[930, 0.316],
						[955, 0.896],
						[1000, 0.196],
						[1025, 0.578],
						[1030, 0],
					],
				],
				[
					4,
					[
						[0, 0],
						[230, 0],
						[235, 0.454],
						[240, 0.152],
						[250, 0.0382],
						[360, 0],
						[370, 0.348],
						[380, 1.4],
						[410, 1.51],
						[430, 1.45],
						[435, 1.32],
						[445, 0.448],
						[460, 0.249],
						[495, 1.1],
						[515, 0.452],
						[535, 0.965],
						[560, 1.24],
						[600, 0.616],
						[625, 1.3],
						[650, 1.03],
						[670, 1.29],
						[700, 1.22],
						[735, 0.643],
						[760, 0.826],
						[790, 0.57],
						[845, 1.29],
						[880, 0.653],
						[900, 1],
						[940, 0.762],
						[990, 1.17],
						[1025, 0.815],
						[1030, 0],
					],
				],
				[
					6,
					[
						[0, 0],
						[230, 0],
						[235, 0.275],
						[305, 0],
						[425, 0.0435],
						[435, 0.32],
						[445, 1.04],
						[455, 1.16],
						[485, 0.918],
						[510, 0.0312],
						[545, 0.202],
						[565, 0.87],
						[595, 1.17],
						[610, 0.975],
						[635, 0.13],
						[655, 0.39],
						[715, 0.105],
						[735, 0.621],
						[765, 0.148],
						[800, 0.741],
						[835, 0.0989],
						[875, 0.603],
						[900, 0.275],
						[935, 0.632],
						[955, 0.221],
						[985, 0.19],
						[1025, 0.68],
						[1030, 0],
					],
				],
				[
					8,
					[
						[0, 0],
						[235, 0],
						[255, 0.307],
						[345, 0.0271],
						[475, 0.0504],
						[490, 0.143],
						[505, 0.998],
						[515, 1.19],
						[550, 0.944],
						[570, 0.184],
						[615, 0.12],
						[630, 0.651],
						[655, 0.874],
						[700, 0.556],
						[750, 0.857],
						[790, 0.369],
						[815, 0.806],
						[850, 0.434],
						[870, 0.841],
						[920, 0.615],
						[940, 0.935],
						[980, 0.229],
						[1005, 0.437],
						[1030, 0],
					],
				],
				[
					9,
					[
						[0, 0],
						[870, 0],
						[885, 0.238],
						[905, 0],
						[970, 0.193],
						[1000, 0],
						[1015, 0.219],
						[1025, 0],
					],
				],
			],
			imaged: true,
		},
		length: 1095,
		gain: 1,
		envelope: [
			[0, 0],
			[235, 0.00102],
			[260, 0.0207],
			[270, 0.0239],
			[295, 0.0232],
			[315, 0.0131],
			[330, 0.0283],
			[345, 0.0301],
			[360, 0.0272],
			[375, 0.0168],
			[390, 0.0366],
			[400, 0.0399],
			[420, 0.0362],
			[440, 0.0153],
			[540, 0.0225],
			[560, 0.0127],
			[685, 0.00897],
			[705, 0.0125],
			[730, 0.00687],
			[1095, 0],
		],
	},
	...noise_notes(DROP, -28),
]

// The countdown's beat (t1RhdhA-ygM 0.69-1.60 s): a 1389 Hz blip (harmonics 1-3), then one 22.05 kHz
// sample of 494.2 Hz's harmonics 1-8, imaged, gliding up an octave from 291 Hz and held, its timbre
// moving along it, over the measured noise. Render miss 4.8 dB against the clip (the measured lines'
// 5.7, top 13.3 kHz), top 20.6 kHz. SOUND 3 only: not clearly better.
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

// Every fitted cue, for SOUND 3.
const FITTED: Fitted = new Map<Measured | Source, ReadonlyArray<Note>>([
	[OVER_WHINE, OVER_WHINE_NOTES],
	[CONFIRM_NEXT, CONFIRM_NOTES],
	[SELECT, SELECT_NOTES],
	[RING, RING_NOTES],
	[ALERT, ALERT_NOTES],
	[DROP, DROP_NOTES],
	[COUNTDOWN, COUNTDOWN_NOTES],
])

// The fitted cues clearly better than SOUND 1 by their fit (render miss, bandwidth, floor), for SOUND 2.
const PROMOTED: Fitted = new Map<Measured | Source, ReadonlyArray<Note>>([
	[OVER_WHINE, OVER_WHINE_NOTES],
	[CONFIRM_NEXT, CONFIRM_NOTES],
	[DROP, DROP_NOTES],
])

const run_board_sound_codec_instruments = { FITTED, PROMOTED }

export { run_board_sound_codec_instruments }
export type { Fitted }
