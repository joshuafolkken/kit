import type { Note } from './run-board-sound-codec-console'
import { run_board_sound_codec_console_map } from './run-board-sound-codec-console-map'
import { run_board_sound_codec_dial } from './run-board-sound-codec-dial'
import type { Measured } from './run-board-sound-codec-measured'
import type { Source } from './run-board-sound-codec-source'
import { run_board_sound_codec_source_confirm } from './run-board-sound-codec-source-confirm'
import { run_board_sound_codec_source_over } from './run-board-sound-codec-source-over'
import type { Spectrum } from './run-board-sound-flux-body'
import type { Knot } from './run-board-sound-trace'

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
const [OVER_NOISE] = OVER_WHINE.noises
const { CONFIRM_NEXT } = run_board_sound_codec_source_confirm
const { SELECT } = run_board_sound_codec_dial

// The game over's whine (syYug2rV1qQ 1.07-4.96 s): one 22.05 kHz sample of an inharmonic cluster, its top
// line 8783 Hz at the native speed, played ever slower to 4019 Hz, each partial's image above half the
// rate kept; its grain the clip's noise locked to the fall, gliding with it, read on to 20 kHz (the
// 16-20 kHz band 14 dB under the strongest, where the clip's grain reaches; the source model stops at
// 16 kHz); the held 3484 Hz voice a sine note of its own.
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
const OVER_WHINE_NOTES: ReadonlyArray<Note> = [
	{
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
				[1, 1],
			],
			imaged: true,
			grain: {
				spectrum: [...(OVER_NOISE?.spectrum ?? []), [16_000, 20_000, -14]],
				level: 5.05,
				seed: OVER_NOISE?.seed ?? 0,
			},
		},
		length: 3885,
		gain: 1,
		envelope: OVER_FALL_ENVELOPE,
		speed: speed_of(OVER_FALL?.pitch ?? []),
	},
	{
		instrument: { pitch: 3484, harmonics: [[1, 1]] },
		length: 3885,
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

// The dial's select (1gaEOHXsamo 6.21-6.48 s): a near-sine 1750 Hz at 22.05 kHz, imaged, with its own
// grain at 1-3 kHz. Render miss 3.6 dB against the clip (the measured lines' 10.9, top 10 kHz against
// the clip's 19.3), top 20.3 kHz. SOUND 3 only: the user preferred the measured select before.
const SELECT_NOTES: ReadonlyArray<Note> = [
	{
		instrument: {
			rate: 22_050,
			pitch: 1750,
			harmonics: [
				[1, 1],
				[2, 0.0671],
				[3, 0.129],
				[4, 0.0106],
			],
			imaged: true,
			grain: {
				spectrum: [
					[20, 300, -18],
					[300, 1000, -10],
					[1000, 2000, 0],
					[2000, 3000, -4],
					[3000, 4000, -10],
					[4000, 5000, -10],
					[5000, 6000, -8],
					[6000, 7000, -17],
					[7000, 8000, -27],
					[8000, 9000, -36],
					[9000, 10_000, -34],
					[10_000, 12_000, -55],
					[12_000, 13_000, -40],
					[13_000, 15_000, -46],
					[15_000, 17_000, -33],
					[17_000, 20_000, -46],
				],
				level: 1.2,
				seed: 13,
			},
		},
		length: 160,
		gain: 1,
		envelope: { attack: 40, decay: 5, sustain: 0.95, release: 60 },
	},
]

// Each fitted cue's notes, keyed by the SOUND 1 data they replace.
type Fitted = ReadonlyMap<Measured | Source, ReadonlyArray<Note>>

// Every fitted cue, for SOUND 3.
const FITTED: Fitted = new Map<Measured | Source, ReadonlyArray<Note>>([
	[OVER_WHINE, OVER_WHINE_NOTES],
	[CONFIRM_NEXT, CONFIRM_NOTES],
	[SELECT, SELECT_NOTES],
])

// The fitted cues clearly better than SOUND 1 by their fit (render miss, bandwidth, floor), for SOUND 2.
const PROMOTED: Fitted = new Map<Measured | Source, ReadonlyArray<Note>>([
	[OVER_WHINE, OVER_WHINE_NOTES],
	[CONFIRM_NEXT, CONFIRM_NOTES],
])

const run_board_sound_codec_instruments = { FITTED, PROMOTED }

export { run_board_sound_codec_instruments }
export type { Fitted }
