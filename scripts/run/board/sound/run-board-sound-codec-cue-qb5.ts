import type { Note } from './run-board-sound-codec-console'
import {
	run_board_sound_codec_instruments_common,
	type Line,
} from './run-board-sound-codec-instruments-common'
import { run_board_sound_codec_menu } from './run-board-sound-codec-menu'
import type { ChipNote } from './run-board-sound-codec-spu'
import type { Spectrum } from './run-board-sound-flux-body'
import { run_board_sound_trace, type Knot } from './run-board-sound-trace'

// The codec's QB5 cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { QB5_FALL_TAIL, QB5_LINES } = run_board_sound_codec_menu
const { level_at } = run_board_sound_trace
const { amplitude, lines_of, one_shot_noise } = run_board_sound_codec_instruments_common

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
		...QB5_FALL_TAIL,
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

const QB5_CHIP: ReadonlyArray<ChipNote> = [
	...lines_of(QB5_LINES).map(function qb5_line(note, index): ChipNote {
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

// The row's chime as adopted (2026-12-10): QB5_CHIP with the clip's spark (yuPnTSSbXBw, read in scratch s3, 2026-12-10).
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

const run_board_sound_codec_cue_qb5 = { QB5_SPARK_CHIP }

export { run_board_sound_codec_cue_qb5 }
