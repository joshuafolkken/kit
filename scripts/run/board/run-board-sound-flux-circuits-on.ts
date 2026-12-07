import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import { run_board_sound_flux_kyu } from './run-board-sound-flux-kyu'
import { run_board_sound_flux_switch_on } from './run-board-sound-flux-switch-on'
import type { Knot } from './run-board-sound-trace'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// The time circuits coming on as the film plays it (ljlqltAzzKE 7.77-11.45 s, the user's 0:07-0:11),
// rebuilt from the values measured on it (scratch `ev.mjs`), as the OPENING's two sounds in the user's
// order (2026-12-07): the switch-on, the "zukyuun" (`run-board-sound-flux-switch-on.ts`), with the
// "kyu-kyu" right after it; and, once the keypad line has typed, the "buun" the board comes up on: the
// plutonium gauges lighting with a hiss and a tone gliding down from 447 to 246 Hz. The clip has no
// onset between the switch-on's end (8.70 s) and the gauges (scratch `onsets.mjs`, 7.7-9.6 s), so the
// kyu units are the confirm set's, placed at the switch-on's end with that set's spacing. The film's
// two faint 612 Hz beeps between them are left out. Computed, never recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { body_of, tones_of } = run_board_sound_flux_body
const { rest } = run_board_sound_voice
const { SWITCH_ON_MS, switch_on_layers } = run_board_sound_flux_switch_on
const { UNIT_MS, unit_layers } = run_board_sound_flux_kyu

// The switch-on's hit ends on the clip's line light; the kyu units follow it, spaced as in the confirm set
// (`run-board-sound-flux-circuits.ts` → CONFIRM_KYU).
const KYU_UNITS_AT_MS = [SWITCH_ON_MS, SWITCH_ON_MS + 95] as const
// 9 dB under the confirm set's balance against its loudest (0.79), the user's first step by ear
// (2026-12-07): on the clips the units' tone sits 18-19 dB under the switch-on's loudest
// (ljlqltAzzKE 8.57 / 8.66 s, ejleQd-l8Qg 8.47 / 8.56 s), where 0.79 put it 6.5 dB under.
const KYU_SCALE = 0.28
// The switch-on and its kyu-kyu, to the second unit's end.
const SWITCHED_ON_MS = KYU_UNITS_AT_MS[1] + UNIT_MS

// From the gauges' hiss (10.10 s): their tone from 10.35 s, both over by 11.45 s.
const GLIDE_AT_MS = 250
const BUUN_MS = 1350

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

// "zukyuun · kyu-kyu": the switch-on, its loudest at `peak`, the two kyu units after it.
function switched_on(peak: number): Sound {
	return { peak, layers: [...switch_on_layers(), ...unit_layers(KYU_UNITS_AT_MS, KYU_SCALE)] }
}

// The gauges' tone over their hiss, the loudest at `peak`.
function buun(peak: number): Sound {
	return {
		peak,
		layers: [
			[body_of(GAUGE_HISS)],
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

const run_board_sound_flux_circuits_on = { BUUN_MS, SWITCHED_ON_MS, buun, switched_on }

export { run_board_sound_flux_circuits_on }
