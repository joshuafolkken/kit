import { run_board_sound_flux_body } from './run-board-sound-flux-body'
import { run_board_sound_flux_k7u_lines } from './run-board-sound-flux-k7u-lines'
import { run_board_sound_flux_k7u_roar } from './run-board-sound-flux-k7u-roar'
import { run_board_sound_flux_lines } from './run-board-sound-flux-lines'
import { run_board_sound_flux_track, type BandTrack } from './run-board-sound-flux-track'
import type { Knot } from './run-board-sound-trace'
import type { Segment } from './run-board-sound-voice'

// k7uPmoGPdog's first time-travel pass, 1.20-17.20 s of the upload, layer by layer as measured on it
// (scratch `tl.mjs`, `gen.mjs`): the spin-up whine from the first sound, the engine coming in and
// shifting gear, the time circuits' beeps, the roar with its flash and its zap, the jump's three bangs
// and the trails burning out into the tail. Times are from 1.20 s of the upload. Computed, never
// recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { tones_of } = run_board_sound_flux_body
const { bangs, track_samples } = run_board_sound_flux_track
const { BEEPS, HIGH_LINE, KO, LINE_CUT_MS, PI, SWEEPS } = run_board_sound_flux_k7u_lines

// The jump: the first bang's low thump, 12.46 s of the upload.
const JUMP_MS = 11_260
// The zap, 10.34 s of the upload: the arcs crackle from it to the jump.
const ZAP_MS = 9140
// The jump's three bangs, evenly apart, the second the sharpest.
const BANG_MS = [11_380, 11_800, 12_220]

// The first flash, 7.54 s of the upload: a burst over the run-up, the high line ducking under it.
const FLASH_MS = 6340
// The second, as the high line cuts: a hiss swelling to the cut, then a hush.
const SECOND_FLASH_MS = LINE_CUT_MS

// The noise's share under the whine and under the engine (amplitude): the clip's pitched-to-noise
// ratio per stage, A-weighted (scratch `split.mjs`), up to the zap; whole on the flashes, as the clip
// has them.
const TRIM_WHINE = 0.5
const TRIM_ENGINE = 0.38
const FLASH_EDGE_MS = 60

// The noise, per band, a level each step (`run-board-sound-flux-k7u-roar.ts`; the partials below left
// out up to the jump).
const ROAR: BandTrack = {
	step_ms: 50,
	seed: 120,
	bands: run_board_sound_flux_k7u_roar.ROAR_BANDS,
	// Under the whine and the engine the noise lies as a low texture: the pitched layer carries it.
	trim: [
		[0, TRIM_WHINE],
		[2900, TRIM_WHINE],
		[3400, TRIM_ENGINE],
		[FLASH_MS - FLASH_EDGE_MS, TRIM_ENGINE],
		[FLASH_MS, 1],
		[FLASH_MS + 300, 1],
		[FLASH_MS + 450, TRIM_ENGINE],
		[SECOND_FLASH_MS - 240, TRIM_ENGINE],
		[SECOND_FLASH_MS - 180, 1],
		[SECOND_FLASH_MS + 420, 1],
		[SECOND_FLASH_MS + 520, TRIM_ENGINE],
		[8900, TRIM_ENGINE],
		[ZAP_MS, 1],
	],
	// From the jump the top band flickers faster than a step: the clip's swing there (k7uPmoGPdog
	// 12.40 s on), matched on the render (scratch `flutter.mjs`).
	flutter: { low_hz: 4000, from_ms: 11_200, rate_hz: { low_hz: 8, high_hz: 32 }, depth: 0.2 },
	// Up to the jump (k7uPmoGPdog 12.46 s) the low band's power gathers to its top; from the jump it
	// does not (scratch `k7u-fit.ts`: the clip's low band profile against the render's, block by block).
	peak_until: { low_hz: 20, hz: 140, q: 1, to_ms: JUMP_MS },
}

// The whine's line before the zap, a pitch each step as it wavers on the clip (k7uPmoGPdog
// 8.50-10.20 s; scratch `whine.mjs`: the line's peak bin each step).
const LINE_FROM_MS = 7300
const LINE_STEP_MS = 100
const LINE_HZ = [
	983, 979, 985, 995, 928, 966, 956, 941, 927, 928, 967, 973, 965, 928, 892, 913, 940, 963,
]

// The spin-up whine, the first sound: a harmonic family (lines up to 6.5 kHz) whose fundamental
// climbs 650 -> 877 Hz in its first 2.4 s, fading by 3.6 s; its fundamental back on the line above
// before the zap.
const WHINE_PITCH: ReadonlyArray<Knot> = [
	[40, 600],
	[500, 651],
	[700, 699],
	[900, 729],
	[1100, 772],
	[1300, 806],
	[1500, 819],
	[1700, 838],
	[1900, 850],
	[2100, 866],
	[2500, 874],
	[2700, 877],
	...LINE_HZ.map((hz, index): Knot => [LINE_FROM_MS + index * LINE_STEP_MS, hz]),
]

function whine_levels(level: number): Array<Knot> {
	return [
		[40, 0],
		[400, level * 0.2],
		[800, level * 0.8],
		[1300, level],
		[2400, level * 0.75],
		[3200, level * 0.25],
		[3600, 0],
	]
}

const WHINE: Segment = tones_of(WHINE_PITCH, [
	{
		ratio: 1,
		levels: [...whine_levels(0.027), [7000, 0], [7300, 0.019], [8900, 0.017], [9300, 0]],
	},
	{
		ratio: 2,
		levels: [...whine_levels(0.014), [7000, 0], [7300, 0.006], [8900, 0.005], [9300, 0]],
	},
	...[0.027, 0.012, 0.022, 0.024, 0.014, 0.01].map((level, index) => ({
		ratio: index + 3,
		levels: whine_levels(level),
	})),
])

// The engine coming in at 4.3 s and revving: 251 -> 269 Hz, a gear shift down to 168 Hz at 6.25 s,
// 168 -> 180 Hz, then 189 -> 218 Hz to 10.35 s and held to the jump; its second partial beside it.
const ENGINE_PITCH: ReadonlyArray<Knot> = [
	[3100, 251],
	[4900, 269],
	[5050, 168],
	[6700, 180],
	[7150, 189],
	[9150, 218],
]

const ENGINE: Segment = tones_of(ENGINE_PITCH, [
	{
		ratio: 1,
		levels: [
			[2900, 0],
			[3100, 0.03],
			[3400, 0.055],
			[4400, 0.035],
			[4900, 0.025],
			[5050, 0.02],
			[6700, 0.025],
			[7150, 0.04],
			[8300, 0.04],
			[9150, 0.03],
			[10_000, 0.02],
			[JUMP_MS, 0.015],
			[JUMP_MS + 40, 0],
		],
	},
	{
		ratio: 2,
		levels: [
			[2900, 0],
			[3300, 0.025],
			[4900, 0.02],
			[5050, 0.03],
			[6700, 0.03],
			[7150, 0.015],
			[JUMP_MS, 0.01],
			[JUMP_MS + 40, 0],
		],
	},
])

const K7U_LAYERS: ReadonlyArray<ReadonlyArray<Segment>> = [
	[{ samples: () => track_samples(ROAR) }],
	[WHINE],
	[ENGINE],
	[HIGH_LINE],
	[PI],
	[KO],
	[BEEPS],
	...SWEEPS.map((sweep) => [sweep]),
	[{ samples: () => bangs(BANG_MS, 0.3, 120) }],
	[run_board_sound_flux_lines.TAIL_HIGH],
	[run_board_sound_flux_lines.TAIL_LOW],
]

const run_board_sound_flux_k7u = {
	BANG_MS,
	FLASH_MS,
	JUMP_MS,
	K7U_LAYERS,
	SECOND_FLASH_MS,
	ZAP_MS,
}

export { run_board_sound_flux_k7u }
