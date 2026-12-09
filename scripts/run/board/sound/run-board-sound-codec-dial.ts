import type { Measured } from './run-board-sound-codec-measured'

// The codec's frequency dial in the call scene (uTocTDcE0PY 10.48-12.40 s, the user's opening
// scenario): a select at each step of the dial, read off the clip (scratch `gen.ts`, `gen-ut-*.json`):
// its sine lines on 1755 Hz's harmonics and their mirrors about 11 025 Hz, over the clip's leftover
// noise. The scene's music sits under 500 Hz, so only 500 Hz and up is read. Computed, never recorded.
// Both confirms play the inventory menu's (`run-board-sound-codec-source-confirm.ts`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

// A select at each step of the dial: a 7060 Hz blip, a 1.5-4 kHz click just after it, a 1755 Hz tail
// (uTocTDcE0PY 11.24-11.46 s; the clip selects three times, at 11.24, 11.51 and 11.71 s).
const SELECT: Measured = {
	lines: [
		{
			at: 0,
			pitch: [
				[5, 7060],
				[60, 7045],
			],
			level: [
				[0, 0],
				[5, 0.00721],
				[10, 0.0119],
				[20, 0.00996],
				[35, 0.00175],
				[60, 0.00183],
				[65, 0],
			],
		},
		{
			at: 80,
			pitch: [
				[5, 1755],
				[10, 1723],
				[25, 1754],
				[45, 1706],
				[65, 1725],
				[70, 1779],
				[75, 1729],
				[85, 1763],
				[120, 1731],
				[130, 1752],
			],
			level: [
				[0, 0],
				[5, 0.0016],
				[20, 0.00275],
				[40, 0],
				[50, 0.00366],
				[55, 0.00336],
				[65, 0],
				[75, 0.00309],
				[80, 0.00668],
				[85, 0.00866],
				[95, 0.00217],
				[105, 0.0029],
				[110, 0],
				[115, 0],
				[120, 0.00263],
				[130, 0.00357],
				[135, 0],
			],
		},
		{
			at: 0,
			pitch: [
				[5, 5295],
				[50, 5288],
			],
			level: [
				[0, 0],
				[10, 0.00498],
				[20, 0.00229],
				[30, 0.00115],
				[35, 0.00279],
				[40, 0.00727],
				[45, 0.00823],
				[55, 0],
			],
		},
		{
			at: 0,
			pitch: [
				[5, 8830],
				[105, 8959],
			],
			level: [
				[0, 0],
				[5, 0.00361],
				[10, 0.00573],
				[15, 0.00616],
				[20, 0.00535],
				[25, 0.00316],
				[30, 0.00209],
				[40, 0.00486],
				[50, 0.00185],
				[65, 0],
				[110, 0],
			],
		},
		{
			at: 50,
			pitch: [
				[5, 9701],
				[160, 9722],
			],
			level: [
				[0, 0],
				[5, 0.000864],
				[25, 0.00192],
				[40, 0.00229],
				[60, 0.00174],
				[75, 0.000669],
				[90, 0.00177],
				[125, 0.00146],
				[135, 0.00056],
				[140, 0.0006],
				[150, 0.00162],
				[155, 0.00168],
				[160, 0.00128],
				[165, 0],
			],
		},
		{
			at: 5,
			pitch: [
				[5, 3525],
				[15, 3530],
				[25, 3628],
				[45, 3479],
			],
			level: [
				[0, 0],
				[5, 0.00255],
				[25, 0.000914],
				[30, 0.00139],
				[35, 0.00274],
				[40, 0.00289],
				[50, 0],
			],
		},
		{
			at: 100,
			pitch: [
				[5, 7043],
				[30, 7047],
			],
			level: [
				[0, 0],
				[5, 0.00205],
				[10, 0.00205],
				[15, 0.00193],
				[20, 0],
				[25, 0],
				[30, 0.00169],
				[35, 0],
			],
		},
		{
			at: 145,
			pitch: [
				[5, 3508],
				[10, 3575],
				[30, 3563],
			],
			level: [
				[0, 0],
				[10, 0.000457],
				[20, 0.00146],
				[25, 0.0012],
				[35, 0],
			],
		},
	],
	noise: {
		spectrum: [
			[500, 1500, -11],
			[1500, 4000, 0],
		],
		knots: [
			[0, 0],
			[10, 0.07],
			[20, 0.18],
			[25, 0.09],
			[35, 1],
			[40, 1],
			[45, 0.53],
			[50, 0.18],
			[60, 0],
			[150, 0],
			[160, 0.15],
			[210, 0.04],
			[220, 0],
		],
		seed: 7,
		peak: 0.0799,
	},
}

const run_board_sound_codec_dial = { SELECT }

export { run_board_sound_codec_dial }
