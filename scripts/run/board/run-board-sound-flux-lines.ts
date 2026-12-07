import { run_board_sound_flux_body } from './run-board-sound-flux-body'
import type { Segment } from './run-board-sound-voice'

// k7uPmoGPdog's first pass, its tail: two faint lines falling as the trails burn out, as measured on
// the clip (scratch `tl.mjs` track, times from 1.20 s of the upload like the pass's). Computed, never
// recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { tones_of } = run_board_sound_flux_body

// The upper line, 5.6 -> 3.65 kHz, from the trails' end.
const TAIL_HIGH: Segment = tones_of(
	[
		[13_500, 5600],
		[14_900, 3650],
	],
	[
		{
			ratio: 1,
			levels: [
				[13_300, 0],
				[13_500, 0.006],
				[14_500, 0.002],
				[15_000, 0],
			],
		},
	],
)

// The tail's end, the pass's last sound: the NOTICE ends on it (`run-board-theme-flux-motion.ts`).
const TAIL_END_MS = 15_920

// The lower line, 3.3 -> 2.25 kHz, to the tail's end.
const TAIL_LOW: Segment = tones_of(
	[
		[14_200, 3300],
		[15_900, 2250],
	],
	[
		{
			ratio: 1,
			levels: [
				[14_100, 0],
				[14_300, 0.009],
				[15_200, 0.003],
				[TAIL_END_MS, 0],
			],
		},
	],
)

const run_board_sound_flux_lines = { TAIL_END_MS, TAIL_HIGH, TAIL_LOW }

export { run_board_sound_flux_lines }
