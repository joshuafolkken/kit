import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import { run_board_sound_flux_switch_on } from './run-board-sound-flux-switch-on'
import type { Knot } from './run-board-sound-trace'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// The time circuits coming on as the film plays it: ljlqltAzzKE 7.77-11.45 s (the user's 0:07-0:11),
// rebuilt from the values measured on it (scratch `ev.mjs`), in its own order and spacing: the user's
// three sounds. Doc's line before it (6.23-7.54 s: a voice, its pitch and vowels moving per
// syllable, absent from the compilation's clean copy) and after it (from 11.8 s) left out. The
// switch-on (`run-board-sound-flux-switch-on.ts`); the diode beeping twice at 612 Hz as the readouts
// light; the plutonium gauges lighting with a hiss and a tone gliding down from 447 to 246 Hz.
// Computed, never recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { body_of, tones_of } = run_board_sound_flux_body
const { rest } = run_board_sound_voice
const { switch_on_layers } = run_board_sound_flux_switch_on

// From the switch-on's start: the beep heard from the hit's end (8.70 s) to 9.35 s and from 9.90 s to
// 10.28 s, the gauges' hiss from 10.10 s, their tone from 10.35 s.
const BEEP_AT_MS = 930
const HISS_AT_MS = 2330
const GLIDE_AT_MS = 2580
const BEEP_HZ = 612
// At the film clip's own level: 39 dB under the switch-on, a few dB over its noise floor. Raised to
// the compilation's clean copy (18 dB under) they stood out as a separate "pin · pin" the user did
// not want after the switch-on.
const BEEP_LEVEL = 0.0027

const BEEPS: ReadonlyArray<Knot> = [
	[0, 0],
	[10, BEEP_LEVEL],
	[640, BEEP_LEVEL],
	[650, 0],
	[1200, 0],
	[1210, BEEP_LEVEL],
	[1570, BEEP_LEVEL],
	[1580, 0],
]
// Its third harmonic as the diode beep has it.
const BEEP = tones_of(
	[[0, BEEP_HZ]],
	[
		{ ratio: 1, levels: BEEPS },
		{ ratio: 3, levels: BEEPS.map(([at, level]) => [at, level * 0.01] as const) },
	],
)

// The gauges' hiss: 10.10-11.45 s, the tone's share taken off its peak.
const GAUGE_HISS: BodyPart = {
	// The tone's own bands held low: under it the clip has little noise.
	spectrum: [
		[210, 357, -10],
		[700, 1071, -11],
		[2100, 2857, -14],
		[5600, 7143, -14],
	],
	knots: [
		[0, 0],
		[25, 0.09],
		[125, 0.12],
		[325, 0.44],
		[625, 1],
		[775, 0.54],
		[1175, 0.26],
		[1225, 0.15],
		[1325, 0.08],
		[1350, 0],
	],
	seed: 31,
	peak: 0.125,
}

// The gauges' tone: its fundamental gliding down, two harmonics over it, each at the clip's own
// amplitude frame by frame.
const GLIDE: ReadonlyArray<Knot> = [
	[0, 447],
	[125, 444],
	[225, 356],
	[375, 335],
	[475, 340],
	[625, 320],
	[675, 318],
	[775, 289],
	[875, 256],
	[1100, 246],
]
const FIRST: ReadonlyArray<Knot> = [
	[0, 0],
	[75, 0.011],
	[125, 0.023],
	[225, 0.031],
	[275, 0.024],
	[425, 0.015],
	[525, 0.013],
	[575, 0.025],
	[725, 0.027],
	[775, 0.025],
	[875, 0.011],
	[1025, 0.006],
	[1100, 0],
]
const SECOND: ReadonlyArray<Knot> = [
	[0, 0],
	[75, 0.002],
	[125, 0.008],
	[175, 0.002],
	[225, 0.006],
	[275, 0.011],
	[325, 0.03],
	[375, 0.035],
	[475, 0.024],
	[525, 0.014],
	[625, 0.007],
	[725, 0.008],
	[775, 0.003],
	[875, 0.002],
	[1100, 0],
]
const THIRD: ReadonlyArray<Knot> = [
	[0, 0],
	[75, 0.004],
	[125, 0.01],
	[225, 0.01],
	[275, 0.024],
	[325, 0.005],
	[375, 0.009],
	[475, 0.009],
	[675, 0.004],
	[725, 0.0013],
	[1100, 0],
]

// The gauges' tone against the switch-on: the switch-on now carries its lines on top of its crackle.
const GLIDE_GAIN = 1.7

function circuits_on(peak: number): Sound {
	return {
		peak,
		layers: [
			...switch_on_layers(),
			[rest(BEEP_AT_MS), BEEP],
			[rest(HISS_AT_MS), body_of(GAUGE_HISS)],
			[
				rest(GLIDE_AT_MS),
				tones_of(
					GLIDE,
					[FIRST, SECOND, THIRD].map((levels, index) => ({
						ratio: index + 1,
						levels: levels.map(([at, level]) => [at, level * GLIDE_GAIN] as const),
					})),
				),
			],
		],
	}
}

const run_board_sound_flux_circuits_on = { circuits_on }

export { run_board_sound_flux_circuits_on }
