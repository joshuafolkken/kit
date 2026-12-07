import { run_board_sound_flux_body } from './run-board-sound-flux-body'
import { run_board_sound_flux_track, type BandTrack } from './run-board-sound-flux-track'
import type { Segment, Sound } from './run-board-sound-voice'

// BTTF1 RE-ENTRY, ejleQd-l8Qg 65.575-67.775 s, the car breaking back in, layer by layer as measured on
// it (scratch `gen.mjs` at a 1024-sample window, `tilt.mjs`, `pk.mjs`, `tr.mjs`, `split.mjs`): the
// crack, the roar loudest in 1.5-4 kHz with its line rising 1.6 -> 4.5 kHz, the dip, the low rumble,
// the line falling 3.6 kHz -> 140 Hz, the rumble's last bursts and the fall. Times are from 65.575 s of
// the upload, the crack. Computed, never recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { tones_of } = run_board_sound_flux_body
const { bangs, track_samples, under } = run_board_sound_flux_track

// The stages the picture follows: the crack's burst, the dip in the roar, the falling line's start
// and end, and the sound's end.
const CRACK_MS = 20
const DIP_MS = 425
const FALL_FROM_MS = 875
const FALL_TO_MS = 1625
const END_MS = 2200
// The low thumps (scratch `tr.mjs`, 20-500 Hz): the roar's, rising across the whole band on the clip,
// and the rumble's, rising only under 500 Hz (scratch `onset.ts`: no rise over 1 kHz), so held under
// it at the bands' order — a burst held only to 1.5 kHz at first order clicks over the quiet tail.
const ROAR_THUMP_MS = [190]
const RUMBLE_THUMPS_MS = [805, 1270, 1430, 1570, 1790]
const RUMBLE_TOP_HZ = 500

// The noise, per band, a level each step (the rising and the falling lines left out of the upper bands).
// Changed: the lowest band and the one over 500 Hz set under their measure and the band over 4 kHz
// over it, so the render's band shares are the clip's (the neighbours' skirts and the cut-off).
const ROAR: BandTrack = {
	step_ms: 20,
	seed: 6557,
	// The clip's own cut-off.
	top_hz: 12_000,
	// The lowest band's power gathers to 140 Hz throughout (scratch `low.mjs`).
	peak_until: { low_hz: 20, hz: 140, q: 1 },
	bands: [
		[
			20,
			150,
			[
				-90, -60, -44, -40, -48, -37, -37, -36, -37, -39, -44, -35, -41, -37, -43, -35, -40, -43,
				-41, -37, -41, -43, -37, -42, -44, -30, -35, -35, -31, -39, -40, -42, -40, -35, -42, -37,
				-32, -28, -34, -32, -34, -32, -37, -31, -39, -36, -31, -40, -41, -30, -33, -30, -30, -34,
				-30, -46, -39, -38, -35, -38, -41, -37, -41, -44, -42, -34, -38, -37, -37, -36, -30, -36,
				-37, -36, -35, -36, -45, -35, -42, -36, -32, -24, -31, -36, -31, -39, -32, -43, -44, -36,
				-43, -44, -27, -38, -37, -35, -38, -46, -46, -50, -48, -50, -53, -53, -55, -53, -63, -65,
				-78, -90, -90,
			],
			[-14, -3, 4],
		],
		[
			150,
			500,
			[
				-90, -60, -26, -20, -29, -23, -27, -27, -25, -28, -20, -25, -22, -25, -26, -28, -28, -25,
				-27, -27, -28, -29, -32, -29, -20, -16, -23, -23, -15, -16, -17, -17, -21, -17, -16, -18,
				-18, -18, -18, -17, -20, -17, -15, -15, -14, -18, -17, -20, -16, -15, -15, -19, -16, -23,
				-23, -25, -20, -22, -19, -25, -24, -24, -30, -24, -24, -24, -26, -23, -25, -27, -25, -31,
				-28, -28, -30, -26, -24, -19, -22, -18, -20, -21, -26, -24, -26, -28, -32, -27, -28, -28,
				-22, -21, -19, -28, -29, -26, -29, -33, -30, -31, -33, -38, -34, -39, -40, -43, -47, -50,
				-64, -83, -90,
			],
			[-2, 0, 1],
		],
		[
			500,
			1500,
			[
				-90, -55, -18, -15, -16, -19, -22, -20, -23, -26, -14, -22, -17, -18, -18, -19, -20, -22,
				-23, -24, -24, -24, -28, -29, -22, -21, -24, -22, -17, -16, -18, -15, -17, -17, -16, -18,
				-21, -17, -19, -21, -19, -20, -20, -20, -24, -20, -21, -18, -22, -21, -23, -22, -20, -21,
				-18, -19, -20, -22, -20, -17, -19, -17, -19, -19, -19, -18, -18, -21, -20, -18, -19, -20,
				-16, -17, -18, -19, -16, -19, -20, -21, -19, -21, -22, -17, -18, -18, -20, -16, -17, -15,
				-19, -20, -20, -20, -24, -21, -22, -23, -24, -22, -24, -24, -26, -27, -29, -32, -34, -41,
				-49, -71, -90,
			],
			[-3, 0, 2],
		],
		[
			1500,
			4000,
			[
				-90, -41, -13, -13, -13, -12, -13, -13, -12, -21, -13, -14, -14, -12, -12, -13, -12, -11,
				-11, -13, -13, -14, -17, -20, -16, -18, -17, -16, -12, -13, -13, -11, -13, -12, -14, -13,
				-14, -14, -13, -13, -12, -12, -13, -14, -16, -13, -12, -13, -13, -15, -16, -13, -14, -15,
				-16, -15, -16, -14, -15, -12, -14, -12, -15, -14, -15, -15, -14, -16, -16, -15, -17, -14,
				-16, -16, -17, -16, -16, -18, -19, -20, -17, -17, -18, -18, -16, -15, -17, -16, -16, -16,
				-17, -18, -17, -18, -19, -19, -21, -20, -20, -21, -23, -26, -27, -28, -30, -32, -34, -40,
				-47, -72, -90,
			],
			[0, 1, -1],
		],
		[
			4000,
			10_000,
			[
				-90, -43, -23, -20, -20, -20, -19, -21, -19, -29, -23, -23, -19, -18, -19, -18, -19, -17,
				-18, -19, -20, -19, -23, -22, -18, -23, -19, -20, -18, -17, -18, -15, -16, -15, -14, -14,
				-15, -15, -13, -15, -14, -16, -13, -16, -14, -13, -15, -16, -16, -17, -15, -15, -16, -16,
				-16, -15, -14, -15, -18, -15, -20, -19, -21, -20, -18, -17, -18, -19, -22, -22, -23, -24,
				-24, -23, -24, -23, -23, -25, -22, -27, -24, -26, -24, -26, -25, -25, -24, -25, -23, -24,
				-25, -27, -25, -26, -26, -25, -25, -28, -27, -29, -31, -32, -34, -35, -38, -40, -42, -49,
				-59, -82, -90,
			],
			[4, -4, -7],
		],
		[
			10_000,
			20_000,
			[
				-90, -76, -75, -87, -78, -90, -75, -82, -74, -87, -80, -73, -89, -83, -88, -73, -79, -70,
				-79, -78, -86, -84, -88, -90, -89, -90, -86, -71, -53, -54, -49, -49, -55, -57, -50, -51,
				-54, -65, -57, -57, -57, -54, -52, -60, -53, -45, -53, -55, -56, -52, -65, -65, -53, -59,
				-62, -64, -64, -48, -56, -67, -50, -50, -59, -72, -69, -67, -75, -86, -87, -84, -77, -78,
				-84, -83, -87, -87, -78, -84, -89, -90, -90, -90, -90, -90, -85, -88, -86, -71, -90, -90,
				-90, -90, -90, -90, -90, -78, -77, -81, -85, -89, -90, -82, -86, -90, -90, -90, -90, -90,
				-90, -90, -90,
			],
			[2, 1, -7],
		],
	],
}

// The line rising through the roar, 1.6 -> 4.5 kHz, quieter in the dip.
const RISING: Segment = tones_of(
	[
		[50, 1620],
		[150, 2000],
		[325, 2230],
		[400, 2440],
		[450, 2670],
		[525, 3020],
		[600, 3770],
		[675, 4170],
		[775, 4290],
		[850, 4450],
	],
	[
		{
			ratio: 1,
			levels: [
				[40, 0],
				[75, 0.1],
				[325, 0.14],
				[425, 0.08],
				[550, 0.1],
				[850, 0.09],
				[875, 0],
			],
		},
	],
)

// The line falling from 3.6 kHz to 140 Hz as the car comes through.
const FALLING: Segment = tones_of(
	[
		[FALL_FROM_MS, 3560],
		[1000, 3000],
		[1050, 2790],
		[1100, 2230],
		[1150, 2040],
		[1200, 1875],
		[1225, 1734],
		[1275, 1500],
		[1325, 1266],
		[1425, 867],
		[1475, 750],
		[1525, 492],
		[1575, 305],
		[1600, 188],
		[FALL_TO_MS, 141],
	],
	[
		{
			ratio: 1,
			levels: [
				[860, 0],
				[900, 0.12],
				[1000, 0.16],
				[1150, 0.18],
				[1250, 0.14],
				[1450, 0.12],
				[1600, 0.12],
				[1650, 0],
			],
		},
	],
)

const RE_ENTRY_LAYERS: ReadonlyArray<ReadonlyArray<Segment>> = [
	[{ samples: () => track_samples(ROAR) }],
	[RISING],
	[FALLING],
	// The crack it breaks in on.
	[{ samples: () => bangs([CRACK_MS], 0.5, 60) }],
	// The thumps the rows' steps smooth away, each its own onset.
	[{ samples: () => bangs(ROAR_THUMP_MS, 0.8, 60) }],
	[{ samples: () => under(bangs(RUMBLE_THUMPS_MS, 0.8, 60), RUMBLE_TOP_HZ) }],
]

// The RE-ENTRY whole at `peak`.
function re_entry(peak: number): Sound {
	return { peak, layers: RE_ENTRY_LAYERS }
}

const run_board_sound_flux_re_entry = {
	CRACK_MS,
	DIP_MS,
	END_MS,
	RUMBLE_THUMPS_MS,
	re_entry,
}

export { run_board_sound_flux_re_entry }
