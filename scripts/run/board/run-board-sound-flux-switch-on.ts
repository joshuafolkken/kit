import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import type { Knot } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment } from './run-board-sound-voice'

// The time circuits switching on, the first of the user's three sounds: ljlqltAzzKE 7.77-8.70 s, the
// film's own Twin Pines scene (FWG3Dfss3Jc 218 s; ejleQd-l8Qg 7.7 s reads the same lines). A hit, then a
// swarm of falling lines, each sliding down exponentially as the readouts light, over a crackle in
// 500-4000 Hz and a faint 5640 Hz whine. The lines read from the spectrogram (scratch `ev.mjs`); the
// crackle and the lines at the clip's balance. Computed, never recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { body_of, tones_of } = run_board_sound_flux_body
const { rest } = run_board_sound_voice

// The crackle under the lines: a hit, a dip, a second swell, sinking to its end; from the swell on,
// the lines carry part of the clip's loudness. The dip's end and the swell as both clips have them
// (ljlqltAzzKE 7.90-8.10 s, ejleQd-l8Qg 7.83-8.03 s): the crackle climbing out of the dip from its
// middle on, about as loud as the lines there, and the swell nearly as loud as the hit.
const SWITCH_ON_PART: BodyPart = {
	spectrum: [
		[500, 1500, 0],
		[1500, 4000, -9],
	],
	knots: [
		[0, 0],
		[50, 0.1],
		[70, 0.73],
		[90, 0.92],
		[130, 0.3],
		[150, 0.23],
		[200, 0.25],
		[280, 0.62],
		[370, 0.43],
		[470, 0.37],
		[750, 0.24],
		[790, 0.1],
		[870, 0.04],
		[930, 0],
	],
	seed: 7,
	peak: 0.524,
}

// One falling line: from `at_ms` after the hit's start, `from_hz` sliding down by e every `FALL_MS`
// for its `ms`, at `level`.
type Line = readonly [at_ms: number, from_hz: number, ms: number, level: number]

const FALL_MS = 550
const LINE_STEPS = 4
const LINE_RISE_MS = 20

const LINES: ReadonlyArray<Line> = [
	[180, 4000, 250, 0.05],
	[200, 3300, 450, 0.06],
	[210, 2550, 600, 0.08],
	[210, 1450, 600, 0.12],
	[230, 1100, 600, 0.08],
	[260, 2800, 350, 0.06],
	[280, 2200, 500, 0.08],
	[330, 1900, 480, 0.08],
	[350, 1300, 480, 0.09],
	[430, 3300, 300, 0.05],
]

function fall(from_hz: number, ms: number): Array<Knot> {
	return Array.from({ length: LINE_STEPS + 1 }, (_, step) => {
		const at = (ms * step) / LINE_STEPS

		return [at, from_hz * Math.exp(-at / FALL_MS)] as const
	})
}

// A line read knot by knot: from `at_ms` after the hit's start, its pitch knots, and its level knots as
// shares of `level`, each from the line's start.
interface TracedLine {
	at_ms: number
	pitch: ReadonlyArray<Knot>
	level: number
	shape: ReadonlyArray<Knot>
}

// The three lines sounding with the hit, their levels read along each line's pitch on both clips
// (ljlqltAzzKE 7.83-8.23 s, ejleQd-l8Qg 7.76-8.16 s): each rings with the hit, all but vanishes while
// the crackle dips, and only the top and the bottom come back with the swell. The top starts with the
// hit; the bottom levels out instead of falling on.
const OPENING_LINES: ReadonlyArray<TracedLine> = [
	{
		at_ms: 55,
		pitch: fall(2400, 350),
		level: 0.08,
		shape: [
			[0, 0],
			[10, 0.79],
			[50, 0.63],
			[60, 0.22],
			[70, 0.11],
			[140, 0.11],
			[150, 0.3],
			[160, 0.45],
			[170, 0.9],
			[195, 0.9],
			[205, 0.28],
			[225, 0.28],
			[235, 0.75],
			[340, 0.75],
			[350, 0],
		],
	},
	{
		at_ms: 70,
		pitch: [
			[0, 1480],
			[15, 1405],
			[45, 1395],
		],
		level: 0.08,
		shape: [
			[0, 0],
			[8, 0.84],
			[15, 0.94],
			[25, 0.67],
			[35, 0.33],
			[45, 0],
		],
	},
	{
		at_ms: 60,
		pitch: [
			[0, 790],
			[55, 780],
			[155, 636],
			[245, 590],
			[345, 568],
			[395, 565],
		],
		level: 0.06,
		shape: [
			[0, 0],
			[5, 1],
			[15, 0.84],
			[35, 0.75],
			[55, 0.75],
			[65, 0.33],
			[75, 0.04],
			[85, 0.15],
			[135, 0.15],
			[145, 0.27],
			[155, 0.27],
			[165, 0.15],
			[195, 0.15],
			[205, 0.24],
			[245, 0.24],
			[255, 0.33],
			[365, 0.33],
			[395, 0],
		],
	},
]

function traced_line({ at_ms, pitch, level, shape }: TracedLine): Array<Segment> {
	const levels = shape.map(([ms, share]): Knot => [ms, share * level])

	return [rest(at_ms), tones_of(pitch, [{ ratio: 1, levels }])]
}

function line([at_ms, from_hz, ms, level]: Line): Array<Segment> {
	const shape: Array<Knot> = [
		[0, 0],
		[LINE_RISE_MS, 1],
		[ms * 0.6, 0.8],
		[ms, 0],
	]

	return traced_line({ at_ms, pitch: fall(from_hz, ms), level, shape })
}

const WHINE: ReadonlyArray<Knot> = [
	[0, 0],
	[180, 0],
	[200, 0.01],
	[810, 0.01],
	[830, 0],
]

// The switch-on's layers, each from the hit's start.
function switch_on_layers(): Array<Array<Segment>> {
	return [
		[body_of(SWITCH_ON_PART)],
		[tones_of([[0, 5640]], [{ ratio: 1, levels: WHINE }])],
		...OPENING_LINES.map((each) => traced_line(each)),
		...LINES.map((each) => line(each)),
	]
}

// The switch-on's length, to the hit's end on the clip: what follows it starts here.
const SWITCH_ON_MS = 930

const run_board_sound_flux_switch_on = { SWITCH_ON_MS, switch_on_layers }

export { run_board_sound_flux_switch_on }
