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
	[70, 2400, 350, 0.08],
	[70, 1500, 300, 0.08],
	[70, 800, 300, 0.06],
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

function line([at_ms, from_hz, ms, level]: Line): Array<Segment> {
	const levels: Array<Knot> = [
		[0, 0],
		[LINE_RISE_MS, level],
		[ms * 0.6, level * 0.8],
		[ms, 0],
	]

	return [rest(at_ms), tones_of(fall(from_hz, ms), [{ ratio: 1, levels }])]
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
		...LINES.map((each) => line(each)),
	]
}

// The switch-on's length, to the hit's end on the clip: what follows it starts here.
const SWITCH_ON_MS = 930

const run_board_sound_flux_switch_on = { SWITCH_ON_MS, switch_on_layers }

export { run_board_sound_flux_switch_on }
