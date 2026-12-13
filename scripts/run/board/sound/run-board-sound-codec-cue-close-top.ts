import { run_board_sound_codec_close } from './run-board-sound-codec-close'
import { run_board_sound_codec_console } from './run-board-sound-codec-console'
import {
	run_board_sound_codec_instruments_common,
	type Fold,
	type Line,
} from './run-board-sound-codec-instruments-common'
import type { ChipNote } from './run-board-sound-codec-spu'
import { run_board_sound_trace, type Knot } from './run-board-sound-trace'

// The codec's CLOSE_TOP cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { envelope_of } = run_board_sound_codec_console
const { CLOSE_LINES } = run_board_sound_codec_close
const { level_at } = run_board_sound_trace
const { amplitude, lines_of, one_shot_noise } = run_board_sound_codec_instruments_common

// The codec's closing on the SPU, the progress's end (uTocTDcE0PY from 42.39 s, the measured sound's
// start, read 500 Hz and up as CLOSE is): CLOSE_TOP's measured lines as looped sines (150 blocks) at
// their measured levels; under them the clip's energy less the music before the sound and less the
// lines as six one-shot ADPCM noise samples, 510-920, 920-1480 and 1480-2320 Hz at 11.025 kHz,
// 2320-3700 and 3700-7700 Hz at 22.05 kHz and the top, 7700-15500 Hz, at 44.1 kHz, each its bands'
// mean shape on its own envelope, falling only from the burst's end on (what rises later is the
// scene's music). Read in scratch s2row (2026-12-10).
const CLOSE_NOISE_AT = 0
const CLOSE_TOP_CHIP: ReadonlyArray<ChipNote> = [
	...lines_of(CLOSE_LINES).map(function close_line(note): ChipNote {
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

// The progress end's whine (the base of the adopted CLOSE_CLEAR_CHIP): CLOSE_TOP_CHIP with the clip's whine clear (uTocTDcE0PY, read in scratch s3,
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

// The progress end as adopted (2026-12-10), its highs clear: the clip's whine is one harmonic tone an octave under the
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

const run_board_sound_codec_cue_close_top = { CLOSE_CLEAR_CHIP }

export { run_board_sound_codec_cue_close_top }
