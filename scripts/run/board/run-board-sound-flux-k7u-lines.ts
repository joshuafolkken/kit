import { run_board_sound_flux_body } from './run-board-sound-flux-body'
import type { Knot } from './run-board-sound-trace'
import type { Segment } from './run-board-sound-voice'

// k7uPmoGPdog's first pass, its pitched events re-read on the clip (the user's ear report,
// 2026-12-07; scratch `bl.mjs`, `pk.mjs`), times from 1.20 s of the upload like the pass's: the time
// circuits' "pi-ko" and three runs of four 4.6 kHz pulses; the high whine line climbing over the
// run-up and cut on the flash; the two rising sweeps into the jump, the "sucked in". Computed, never
// recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { tones_of } = run_board_sound_flux_body

// A pulse's edges and its held length.
const PULSE_EDGE_MS = 4
const PULSE_MS = 25

// The user's by-ear direction (2026-12-07), above the measured value: the pi-ko and the beeps 3 dB
// louder than the clip has them over the roar, so they carry.
const HEARD_GAIN = 10 ** (3 / 20)

function pulses(starts: ReadonlyArray<number>, measured: number): Array<Knot> {
	const level = measured * HEARD_GAIN

	return starts.flatMap((at): Array<Knot> => [
		[at, 0],
		[at + PULSE_EDGE_MS, level],
		[at + PULSE_MS - PULSE_EDGE_MS, level],
		[at + PULSE_MS, 0],
	])
}

// The beeps' level as measured: the clip's pulses over the roar.
const BEEP_LEVEL = 0.05
// Three runs of four pulses, at the clip's onsets.
const RUN_STARTS = [4175, 4508, 4838]
const PULSE_OFFSETS = [0, 54, 108, 166]
const BEEP_STARTS = RUN_STARTS.flatMap((at) => PULSE_OFFSETS.map((offset) => at + offset))
const BEEPS: Segment = tones_of(
	[[0, 4610]],
	[{ ratio: 1, levels: pulses(BEEP_STARTS, BEEP_LEVEL) }],
)
// The "pi-ko" before them: a short swell on the high line, then a lower pulse.
const PI: Segment = tones_of([[0, 5810]], [{ ratio: 1, levels: pulses([3548], 0.018) }])
const KO: Segment = tones_of([[0, 4080]], [{ ratio: 1, levels: pulses([3565], BEEP_LEVEL) }])

// The high whine line: 5.7 -> 7.95 kHz from where the spin-up's partials fade to the flash, ducking on
// the first flash, cut as the second flashes.
const LINE_CUT_MS = 7080
const HIGH_LINE: Segment = tones_of(
	[
		[3000, 5695],
		[3300, 5848],
		[3750, 6047],
		[4200, 6434],
		[4350, 6598],
		[5100, 6645],
		[5400, 6773],
		[6000, 7207],
		[6300, 7430],
		[6750, 7711],
		[LINE_CUT_MS, 7950],
	],
	[
		{
			ratio: 1,
			levels: [
				[2900, 0],
				[3100, 0.028],
				[3600, 0.013],
				[3800, 0.032],
				[4200, 0.015],
				[4400, 0.009],
				[4600, 0.017],
				[5000, 0.017],
				[5400, 0.02],
				[6000, 0.016],
				[6300, 0.017],
				[6360, 0.008],
				[6700, 0.01],
				[LINE_CUT_MS - 10, 0.01],
				[LINE_CUT_MS, 0],
			],
		},
	],
)

// A rising sweep: its pitch knots and its level knots, swelling to a cut; its octave at `octave` of
// its level.
function sweep(pitch: ReadonlyArray<Knot>, levels: ReadonlyArray<Knot>, octave = 0): Segment {
	const above = levels.map(([at, level]): Knot => [at, level * octave])

	return tones_of(pitch, [
		{ ratio: 1, levels },
		{ ratio: 2, levels: above },
	])
}

// Into the jump, 656 -> 832 Hz with its octave, cut before its thump; then 469 -> 891 Hz between its
// bangs.
const SWEEPS: ReadonlyArray<Segment> = [
	sweep(
		[
			[10_650, 656],
			[10_900, 797],
			[11_150, 832],
		],
		[
			[10_550, 0],
			[10_700, 0.04],
			[10_950, 0.07],
			[11_150, 0.05],
			[11_190, 0],
		],
		0.8,
	),
	sweep(
		[
			[11_450, 469],
			[11_600, 609],
			[11_750, 715],
			[11_800, 891],
		],
		[
			[11_420, 0],
			[11_500, 0.08],
			[11_700, 0.09],
			[11_800, 0.1],
			[11_840, 0],
		],
	),
]

const run_board_sound_flux_k7u_lines = {
	BEEPS,
	BEEP_STARTS,
	HIGH_LINE,
	KO,
	LINE_CUT_MS,
	PI,
	SWEEPS,
}

export { run_board_sound_flux_k7u_lines }
