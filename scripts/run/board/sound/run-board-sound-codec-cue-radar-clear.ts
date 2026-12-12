import { run_board_sound_codec_spu, type ChipNote } from './run-board-sound-codec-spu'
import type { Knot } from './run-board-sound-trace'

// The codec's RADAR_CLEAR cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

// The radar clearing on the PS2's SPU2 at 48 kHz, fitted to 8twQWh_XpTs 5.03-6.06 s (scratch radar,
// 2026-12-10): one 48 kHz sample of the clip's 2100 Hz tone, its odd partials at the clip's levels
// against the fundamental, looped over RADAR_LOOP blocks (whole cycles of each); keyed twice, a short
// strike held flat and cut, then a strike held and let down in a straight line to silence, as the
// clip's linear decrease does, its pitch register lifted for a moment near its end (RADAR_RISE) as the
// clip's tone bends up. No noise layer: the clip's clicks are its key-ons, the only noise the ADPCM's
// own coding. The loop is 80 blocks, two of the tone's 40-block periods: the sample's first copy is
// coded from silence and the encoder has not settled within 40 blocks, so a 40-block loop repeated
// that unsettled coding error as a 42.9 Hz comb some 20 dB above a settled loop's.
const RADAR_LOOP = 80
const RADAR_RISE: ReadonlyArray<Knot> = [
	[0, 1],
	[674, 1],
	[678, 2110 / 2100],
	[694, 2110 / 2100],
	[698, 1],
]
const RADAR_INSTRUMENT = {
	rate: run_board_sound_codec_spu.SPU2_RATE,
	pitch: 2100,
	harmonics: [
		[1, 1],
		[3, 0.286],
		[5, 0.122],
		[7, 0.0471],
	],
} as const
const RADAR_CLEAR_CHIP: ReadonlyArray<ChipNote> = [
	{
		note: {
			instrument: RADAR_INSTRUMENT,
			length: 71,
			gain: 1,
			envelope: [
				[0, 0],
				[1, 0.181],
				[70, 0.181],
				[71, 0],
			],
			at: 24,
		},
		blocks: RADAR_LOOP,
		rate: run_board_sound_codec_spu.SPU2_RATE,
	},
	{
		note: {
			instrument: RADAR_INSTRUMENT,
			length: 854,
			gain: 1,
			envelope: [
				[0, 0],
				[1, 0.179],
				[102, 0.179],
				[854, 0],
			],
			speed: RADAR_RISE,
			at: 124,
		},
		blocks: RADAR_LOOP,
		rate: run_board_sound_codec_spu.SPU2_RATE,
	},
]

const run_board_sound_codec_cue_radar_clear = { RADAR_CLEAR_CHIP }

export { run_board_sound_codec_cue_radar_clear }
