import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import type { Samples } from './run-board-sound-shape'
import { run_board_sound_trace, type Knot } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'

// The car's own sounds, each rebuilt from the values measured on a section of ejleQd-l8Qg (its on-screen
// label beside it) or zZoBTajfBuE: bands, loudness knots and the clip's own peak (scratch `fit.ts`).
// Computed, never recorded. As measured unless a line says what changed.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { body, body_of, knots_for, tones_of } = run_board_sound_flux_body
const HELD_FADE_MS = 120

// One measured part as a sound at `peak`.
function sound_of(part: BodyPart, peak: number, more: ReadonlyArray<Segment> = []): Sound {
	return { peak, layers: [[body_of(part)], ...more.map((segment) => [segment])] }
}

// DOOR OPEN, ejleQd-l8Qg 1.41 s: a latch, then a pneumatic hiss.
const DOOR_OPEN: BodyPart = {
	spectrum: [
		[150, 500, 0],
		[1500, 4000, -1],
		[4000, 10_000, -2],
	],
	knots: [
		[0, 0],
		[10, 0.14],
		[50, 0.87],
		[130, 0.94],
		[170, 0.35],
		[350, 0.25],
		[930, 0.35],
		[990, 0.15],
		[1050, 0.07],
		[1060, 0],
	],
	seed: 141,
	peak: 0.886,
}

// DOOR CLOSE, ejleQd-l8Qg 3.29 s: a hiss, then the latch shutting.
const DOOR_CLOSE: BodyPart = {
	spectrum: [
		[20, 150, -10],
		[150, 500, 0],
		[1500, 4000, -2],
		[4000, 10_000, 0],
	],
	knots: [
		[0, 0],
		[10, 0.17],
		[30, 0.1],
		[70, 0.7],
		[110, 0.26],
		[130, 0.17],
		[230, 0.99],
		[390, 0.52],
		[710, 0.5],
		[1090, 0.54],
		[1110, 0.32],
		[1150, 0.95],
		[1270, 0.12],
		[1330, 0.04],
		[1360, 0],
	],
	seed: 329,
	peak: 0.327,
}

// ENGINE ON, ejleQd-l8Qg 17.85 s: the starter, then the idle — firing harmonics of a 31.5 Hz beat (94,
// 127, 186, 220 and 278 Hz on the track) over the noise. Changed: the noise's lowest band 6 dB under its
// fit, as the harmonics carry that loudness.
const ENGINE_ON: BodyPart = {
	spectrum: [
		[20, 150, -6],
		[150, 500, -20],
		[500, 1500, -28],
		[1500, 4000, -29],
		[4000, 10_000, -24],
	],
	knots: [
		[0, 0],
		[25, 0.31],
		[425, 0.43],
		[625, 1],
		[1375, 0.49],
		[2475, 0.5],
		[2775, 0.63],
		[4875, 0.04],
		[5175, 0.01],
		[5220, 0],
	],
	seed: 1785,
	peak: 0.503,
}

const IDLE_KNOTS: ReadonlyArray<Knot> = [
	[0, 0],
	[425, 0],
	[625, 1],
	[1375, 0.49],
	[2475, 0.5],
	[2775, 0.63],
	[4875, 0.04],
	[5220, 0],
]

function idle(level: number): ReadonlyArray<Knot> {
	return IDLE_KNOTS.map(([at, share]) => [at, share * level] as const)
}

const IDLE = tones_of(
	[[0, 31.5]],
	[
		{ ratio: 3, levels: idle(0.13) },
		{ ratio: 4, levels: idle(0.14) },
		{ ratio: 6, levels: idle(0.045) },
		{ ratio: 7, levels: idle(0.04) },
		{ ratio: 9, levels: idle(0.05) },
	],
)

// ENGINE OFF, ejleQd-l8Qg 23.85 s: the idle swelling and dying.
const ENGINE_OFF: BodyPart = {
	spectrum: [
		[20, 150, 0],
		[150, 500, -15],
		[500, 1500, -14],
	],
	knots: [
		[0, 0],
		[25, 0.19],
		[125, 0.53],
		[575, 0.93],
		[775, 1],
		[925, 0.41],
		[1375, 0.2],
		[1475, 0.07],
		[1675, 0.01],
		[1750, 0],
	],
	seed: 2385,
	peak: 0.586,
}

// DELOREAN DRIVING, ejleQd-l8Qg 44.24 s: the second of its three passes, the one that fits whole under
// a run-up — the car coming on, passing and going.
const DRIVE: BodyPart = {
	spectrum: [
		[20, 150, 0],
		[150, 500, -9],
		[500, 1500, -7],
	],
	knots: [
		[0, 0],
		[25, 0.02],
		[1025, 0.27],
		[1525, 0.3],
		[1875, 0.59],
		[2075, 0.61],
		[2125, 0.46],
		[2325, 1],
		[3025, 0.41],
		[3325, 0.04],
		[3470, 0],
	],
	seed: 4424,
	peak: 0.235,
}

// BTTF1 RE-ENTRY, ejleQd-l8Qg 65.57 s: the car breaking back in, one roar with a dip and a swell.
const RE_ENTRY: BodyPart = {
	spectrum: [
		[20, 150, -16],
		[150, 500, -1],
		[500, 1500, 0],
		[1500, 4000, 0],
	],
	knots: [
		[0, 0],
		[13, 0.01],
		[38, 0.65],
		[163, 0.87],
		[188, 0.59],
		[338, 0.93],
		[463, 0.42],
		[688, 1],
		[1863, 0.5],
		[2163, 0.02],
		[2210, 0],
	],
	seed: 6557,
	peak: 1,
}

// BTTF1 FROZEN OVER, ejleQd-l8Qg 68.36 s: the frozen car's vents hissing, a spurt now and then. Changed:
// a board moment shorter than the clip takes its first stretch, faded out (`knots_for`).
const FROZEN_SPECTRUM: BodyPart['spectrum'] = [
	[20, 150, -4],
	[150, 500, 0],
	[1500, 4000, -6],
	[4000, 10_000, -15],
]
const FROZEN_KNOTS: ReadonlyArray<Knot> = [
	[0, 0],
	[50, 0.19],
	[1450, 0.3],
	[2450, 0.26],
	[2650, 0.24],
	[2850, 0.39],
	[4650, 0.25],
	[4950, 0.39],
	[8050, 0.21],
	[8150, 1],
	[8650, 0.38],
	[10_750, 0.22],
	[11_150, 0.21],
	[11_450, 0.25],
	[14_350, 0.17],
	[14_550, 0.25],
	[15_550, 0.14],
	[15_770, 0],
]

function frozen(ms: number, peak: number): Sound {
	return sound_of(
		{
			spectrum: FROZEN_SPECTRUM,
			knots: knots_for(FROZEN_KNOTS, ms, HELD_FADE_MS),
			seed: 6836,
			peak: 0.127,
		},
		peak,
	)
}

// The flux capacitor fluxing, zZoBTajfBuE 97.73 s (a game mod's set; not checked against the film): a
// crackling hiss above 1500 Hz over a 60 Hz hum. Changed: past the clip's measured stretch it holds at
// its mean level for as long as the row types, then fades.
const CAPACITOR_SPECTRUM: BodyPart['spectrum'] = [
	[20, 150, -10],
	[150, 500, -15],
	[1500, 4000, -3],
	[4000, 10_000, 0],
]
const CAPACITOR_KNOTS: ReadonlyArray<Knot> = [
	[0, 0],
	[25, 0.39],
	[375, 0.67],
	[1225, 0.7],
	[1325, 0.66],
	[1725, 0.75],
	[1975, 0.49],
	[2075, 0.87],
	[3075, 0.86],
	[3525, 0.53],
	[3775, 0.75],
]
const CAPACITOR_MEAN = 0.75

function capacitor(ms: number): Samples {
	const knots = knots_for(
		[...CAPACITOR_KNOTS, [Math.max(ms, 3776), CAPACITOR_MEAN]],
		ms,
		HELD_FADE_MS,
	)
	const hiss = run_board_sound_flux_body.at_peak(body(CAPACITOR_SPECTRUM, knots, 9773), 0.316)
	const hum = run_board_sound_trace.family(
		[[0, 60]],
		[{ ratio: 1, levels: knots.map(([at, share]) => [at, share * 0.0068] as const) }],
	)

	run_board_sound_voice.add_into(hiss, hum, 0)

	return hiss
}

const run_board_sound_flux_car = {
	capacitor,
	door_close: (peak: number): Sound => sound_of(DOOR_CLOSE, peak),
	door_open: (peak: number): Sound => sound_of(DOOR_OPEN, peak),
	drive: (peak: number): Sound => sound_of(DRIVE, peak),
	engine_off: (peak: number): Sound => sound_of(ENGINE_OFF, peak),
	engine_on: (peak: number): Sound => sound_of(ENGINE_ON, peak, [IDLE]),
	frozen,
	re_entry: (peak: number): Sound => sound_of(RE_ENTRY, peak),
}

export { run_board_sound_flux_car }
