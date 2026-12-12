import type { Note } from './run-board-sound-codec-console'
import {
	run_board_sound_codec_instruments_common,
	type Line,
} from './run-board-sound-codec-instruments-common'
import type { ChipNote } from './run-board-sound-codec-spu'
import type { Knot } from './run-board-sound-trace'

// The codec's ALERT cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { hiss_note } = run_board_sound_codec_instruments_common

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

// A line's partials at `pitch`: ALERT_PARTIALS under ALERT_TOP.
function alert_partials(pitch: number): Array<Line> {
	return ALERT_PARTIALS.filter(function below([multiple]): boolean {
		return multiple * pitch < ALERT_TOP
	})
}

// The rough alert's lines (the user's ear, 2026-12-10: S3's grit unheard, masked under the lines; scratch
// c48 `width.ts`): from ALERT_ROUGH_FROM Hz the clip's lines are smeared, 70-94 Hz wide at -20 dB
// against the plain partials' 23-56 Hz, their peaks lower. Each partial there keeps ALERT_ROUGH_LINE of its
// level and gains a skirt, ALERT_ROUGH_SKIRT (Hz off it and level re its own) on either side: lines
// one loop cycle apart (150 blocks at 44.1 kHz, 10.5 Hz), whose beats at 10-84 Hz roughen it.
const ALERT_ROUGH_FROM = 2000
const ALERT_ROUGH_LINE = 0.6
const ALERT_ROUGH_SKIRT: ReadonlyArray<readonly [hz: number, level: number]> = [
	[10.5, 0.3],
	[21, 0.25],
	[31.5, 0.2],
	[42, 0.15],
]

// `alert_partials` at `pitch`, each from ALERT_ROUGH_FROM Hz with its skirt.
function alert_rough_partials(pitch: number): Array<Line> {
	return alert_partials(pitch).flatMap(function rough([multiple, level]): Array<Line> {
		if (multiple * pitch < ALERT_ROUGH_FROM) return [[multiple, level]]
		const skirt = ALERT_ROUGH_SKIRT.flatMap(([off, share]): Array<Line> => [
			[multiple - off / pitch, level * share],
			[multiple + off / pitch, level * share],
		])

		return [[multiple, level * ALERT_ROUGH_LINE], ...skirt]
	})
}

// A ladder line keyed: its own 44.1 kHz looped sample of the rough partials at its step's pitch.
function alert_line([step, at, envelope]: AlertLine): ChipNote {
	const pitch = ALERT_BASE * 2 ** (step / ALERT_STEPS_PER_OCTAVE)
	const harmonics = alert_rough_partials(pitch)
	const length = envelope.at(-1)?.[0] ?? 0

	return {
		note: { instrument: { rate: 44_100, pitch, harmonics }, length, gain: 1, envelope, at },
		blocks: 150,
	}
}

// The alert rougher and heavier (the user's ear: rougher, grittier, heavier than the alert of
// 2026-12-09, 2026-12-10; DVmL_6XyVhE from 1.04 s, its floor a percentile per band): the glide and the
// rough lines over the clip's grit, the floor between its lines, one one-shot 22.05 kHz ADPCM noise
// sample. The clip stands silent before the alert and the second upload (29ayN0ExAFw) has the floor
// within 5 dB, so it is the alert's own, 10-30 dB over the plain lines': flat from 50 Hz to 4 kHz (the low body under the
// lines too), 10 dB down to 10 kHz; its envelope the clip's floor over time, re its hold. Refitted
// (scratch c48 `alert.ts`, 2026-12-10): per band the mean of its misses against the clip's floor over
// the hold and over the tail, the tail held longer, as the clip's floor decays slower.
const ALERT_GRIT_GAIN = 0.9
const ALERT_GRIT_NOTE: Note = {
	...hiss_note(
		[
			[50, 450, -3.5],
			[450, 1000, 2.5],
			[1000, 1500, -6.3],
			[1500, 2000, -1.7],
			[2000, 3000, 0.3],
			[3000, 4000, 3.4],
			[4000, 6000, -7.8],
			[6000, 10_000, -5.5],
		],
		[
			[0, 0],
			[50, 0.02],
			[100, 0.15],
			[150, 0.6],
			[200, 1],
			[340, 1],
			[375, 0.56],
			[425, 0.4],
			[475, 0.24],
			[525, 0.12],
			[575, 0.075],
			[625, 0.048],
			[675, 0.03],
			[725, 0.015],
			[775, 0.0105],
			[825, 0.0045],
			[845, 0],
		],
		0,
	),
	gain: ALERT_GRIT_GAIN,
}
const ALERT_GRIT_CHIP: ReadonlyArray<ChipNote> = [
	ALERT_GLIDE,
	...ALERT_LINES.map((line) => alert_line(line)),
	{ note: ALERT_GRIT_NOTE, blocks: 0 },
]

const run_board_sound_codec_cue_alert = { ALERT_GRIT_CHIP }

export { run_board_sound_codec_cue_alert }
