import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import type { Samples } from './run-board-sound-shape'
import type { Knot } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'

// The time-travel sounds, each rebuilt from the values measured on a clip (scratch `fit.ts`: bands,
// loudness knots, the clip's own peak per part; partials from the clip's peak track). Computed, never
// recorded. As measured unless a line says what changed.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { body_of, tones_of } = run_board_sound_flux_body
const { sound_samples } = run_board_sound_voice

// The levels of a tone held between knots, at `level`.
function held(level: number, knots: ReadonlyArray<Knot>): Array<Knot> {
	return knots.map(([at, share]) => [at, share * level])
}

// The NOTICE's run-up, k7uPmoGPdog 8.42-12.42 s: the last stretch before the jump of that upload's
// first time-travel pass — a roar in 150-4000 Hz with the engine's note gliding up from 186 to 212 Hz
// and a 930 Hz line over it. Changed: the pass's run-up is longer than the board's; the board hears
// its last stretch only, so the jump lands on the board's.
const K7_BUILD: BodyPart = {
	spectrum: [
		[20, 150, -14],
		[150, 500, -2],
		[500, 1500, 0],
		[1500, 4000, 0],
		[4000, 10_000, -38],
	],
	knots: [
		[0, 0],
		[25, 0.51],
		[1725, 0.69],
		[1925, 0.49],
		[2125, 0.71],
		[2575, 0.63],
		[3375, 0.43],
		[3575, 0.83],
		[3975, 1],
		[4000, 0],
	],
	seed: 842,
	peak: 0.475,
}

const K7_ENGINE: Segment = tones_of(
	[
		[0, 186],
		[1800, 212],
	],
	[
		{
			ratio: 1,
			levels: held(0.033, [
				[0, 0],
				[30, 1],
				[1800, 1],
				[2200, 0],
			]),
		},
	],
)

const K7_LINE: Segment = tones_of(
	[[0, 930]],
	[
		{
			ratio: 1,
			levels: [
				[0, 0],
				[500, 0],
				[600, 0.03],
				[1000, 0.04],
				[1400, 0.076],
				[1780, 0.03],
				[1900, 0],
			],
		},
	],
)

function k7_build(): Samples {
	return sound_samples({ peak: 1, layers: [[body_of(K7_BUILD)], [K7_ENGINE], [K7_LINE]] })
}

// The jump and its trails burning out, k7uPmoGPdog 12.42-17.00 s: a boom with a 53 Hz thump, the roar
// falling away.
const K7_JUMP: BodyPart = {
	spectrum: [
		[20, 150, 0],
		[150, 500, -1],
		[500, 1500, -5],
		[1500, 4000, -6],
	],
	knots: [
		[0, 0],
		[25, 0.66],
		[325, 0.89],
		[975, 0.76],
		[1625, 0.29],
		[1975, 0.41],
		[2525, 0.15],
		[3075, 0.17],
		[3325, 0.1],
		[3625, 0.04],
		[4375, 0.02],
		[4580, 0],
	],
	seed: 1242,
	peak: 0.819,
}

const K7_THUMP: Segment = tones_of(
	[[0, 53]],
	[
		{
			ratio: 1,
			levels: held(0.067, [
				[0, 0],
				[180, 0],
				[220, 1],
				[980, 1],
				[1100, 0],
			]),
		},
	],
)

function k7_jump(peak: number): Sound {
	return { peak, layers: [[body_of(K7_JUMP)], [K7_THUMP]] }
}

// BTTF1 TIME TRAVEL, ejleQd-l8Qg 54.60-64.25 s, for the ENDING: its rise (a roar in 150-4000 Hz with a
// 328 Hz note), its boom and its trails. Changed: the board's run-up is shorter than the rise and its
// hold; the hold is left out, the rise running straight into the boom.
const RISE: BodyPart = {
	spectrum: [
		[20, 150, -9],
		[150, 500, 0],
		[500, 1500, -15],
		[1500, 4000, -6],
	],
	knots: [
		[0, 0],
		[25, 0.03],
		[325, 0.25],
		[1225, 0.8],
		[1275, 1],
		[1300, 0],
	],
	seed: 5460,
	peak: 0.195,
}

const RISE_NOTE: Segment = tones_of(
	[[0, 328]],
	[
		{
			ratio: 1,
			levels: held(0.016, [
				[0, 0],
				[325, 0.4],
				[1225, 1],
				[1300, 0],
			]),
		},
	],
)

const BOOM: BodyPart = {
	spectrum: [
		[20, 150, 0],
		[150, 500, -4],
		[500, 1500, -5],
		[1500, 4000, -23],
		[4000, 10_000, -23],
	],
	knots: [
		[0, 0],
		[13, 0.82],
		[413, 0.79],
		[513, 0.73],
		[663, 0.9],
		[713, 0.4],
		[738, 0.39],
		[750, 0],
	],
	seed: 6095,
	peak: 0.49,
}

const TRAILS: BodyPart = {
	spectrum: [
		[20, 150, -2],
		[150, 500, 0],
		[500, 1500, -1],
		[1500, 4000, -2],
	],
	knots: [
		[0, 0],
		[25, 0.61],
		[175, 0.96],
		[975, 0.35],
		[1375, 0.6],
		[1825, 0.14],
		[2175, 0.05],
		[2475, 0.01],
		[2550, 0],
	],
	seed: 6170,
	peak: 0.294,
}

const RISE_MS = 1300

function rise(peak: number): Sound {
	return { peak, layers: [[body_of(RISE)], [RISE_NOTE]] }
}

// The boom and the trails after it, in the clip's order.
function departure(peak: number): Sound {
	return {
		peak,
		layers: [[body_of(BOOM)], [run_board_sound_voice.rest(750), body_of(TRAILS)]],
	}
}

const run_board_sound_flux_travel = { RISE_MS, departure, k7_build, k7_jump, rise }

export { run_board_sound_flux_travel }
