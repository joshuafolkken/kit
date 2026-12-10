import type { Source } from './run-board-sound-codec-source'

// The confirm the user picked next for SOUND 2 (`run-board-sound-codec-variant.ts`), played as the codec
// comes on and as the frequency locks: the inventory menu's confirm (NhIwPZgpxqc 3.68-3.86 s, its AAC
// upload), the dial voice, 1762 Hz at a 22 050 Hz rate, harmonics 1-6 alone, the sixth the loudest,
// imaged as the rule has it (the fourth to sixth images 18.6, 9.8 and 2.0 dB under, the rule 16.7, 9.0
// and 1.8 dB). Fitted as the OPENING's are (`run-board-sound-codec-source-opening.ts`; scratch
// codec-confirm2 `fit.ts`, 2026-12-09); the capture between the clip's sounds is digital silence, so
// the noise is the clip's floor less the voice's own: a click at the onset and a low texture, 2.2 % of
// the sound's energy. Computed, never recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a source is its numbers */

const CONFIRM_NEXT: Source = {
	voices: [
		{
			at: 10,
			pitch: [
				[0, 1762],
				[230, 1762],
			],
			envelope: [
				[0, 0],
				[5, 0.0116],
				[10, 0.0264],
				[50, 0.033],
				[185, 0.0158],
				[190, 0.0115],
				[195, 0.00396],
				[200, 0.00026],
				[210, 0.00014],
				[220, 0.0000351],
				[230, 0],
			],
			harmonics: [
				{
					multiple: 1,
					ratio: [
						[0, 0.0979],
						[230, 0.153],
					],
				},
				{
					multiple: 2,
					ratio: [
						[0, 0.148],
						[230, 0.0967],
					],
				},
				{
					multiple: 3,
					ratio: [
						[0, 0.182],
						[230, 0.174],
					],
				},
				{
					multiple: 4,
					ratio: [
						[0, 0.468],
						[230, 0.47],
					],
				},
				{
					multiple: 5,
					ratio: [
						[0, 0.21],
						[230, 0.204],
					],
				},
				{
					multiple: 6,
					ratio: [
						[0, 0.813],
						[230, 0.82],
					],
				},
			],
			rate: 22_050,
			imaged: true,
		},
	],
	noises: [
		{
			spectrum: [
				[500, 1000, -16],
				[1000, 2000, -13],
				[2000, 3000, -16],
				[3000, 4000, -12],
				[4000, 5000, -15],
				[5000, 6000, -18],
				[6000, 7000, -18],
				[7000, 8000, -4],
				[8000, 9000, -17],
				[9000, 10_000, -29],
				[10_000, 11_000, 0],
				[11_000, 12_000, -7],
				[12_000, 13_000, -53],
				[13_000, 14_000, -49],
				[14_000, 16_000, -22],
			],
			knots: [
				[0, 0],
				[5, 0],
				[10, 0.074],
				[15, 0.74],
				[20, 1],
				[35, 0.095],
				[45, 0.072],
				[70, 0.099],
				[175, 0.079],
				[195, 0.12],
				[200, 0.2],
				[205, 0.12],
				[210, 0.023],
				[225, 0.0081],
				[235, 0.0014],
				[240, 0],
			],
			seed: 7,
			peak: 0.0343,
		},
	],
}

// The confirm as the frequency locks: CONFIRM_NEXT's data under a key of its own, so a sound set can
// play it apart from the confirm as the codec comes on (`run-board-sound-codec-instruments.ts` →
// `CONFIRM_ON_RIP_CHIP`, `CONFIRM_RIP_CHIP`).
const CONFIRM_LOCK: Source = { ...CONFIRM_NEXT }

const run_board_sound_codec_source_confirm = { CONFIRM_LOCK, CONFIRM_NEXT }

export { run_board_sound_codec_source_confirm }
