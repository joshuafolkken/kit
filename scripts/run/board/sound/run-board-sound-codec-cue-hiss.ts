import { run_board_sound_codec_instruments_common } from './run-board-sound-codec-instruments-common'
import type { ChipNote } from './run-board-sound-codec-spu'

// The codec's HISS cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { hiss_note } = run_board_sound_codec_instruments_common

// The opening's static on the SPU (uTocTDcE0PY 13.40-14.68 s): two one-shot ADPCM noise samples, the
// clip's burst and its darker thinning tail keyed as the burst ends, the tail's last swell, its faint
// whistles left out (far under the noise). Their band edges at order 16 (`hiss_note`); the capture's
// cut at HISS_TOP. Its level against the call: `run-board-sound-palettes-codec.ts` → `HISS_PEAK`.
const HISS_TOP = 10_000

const HISS_BURST_NOTE = hiss_note(
	[
		[500, 1500, 2.8],
		[1500, 4000, -2],
		[4000, 7000, -3.3],
		[7000, 8250, -4.9],
		[8250, 10_000, -6.3],
	],
	[
		[0, 0],
		[3, 0.42],
		[22, 0.45],
		[32, 0.7],
		[48, 1],
		[115, 1],
		[165, 0.88],
		[215, 0.97],
		[318, 0.95],
		[320, 0],
	],
	0,
)
const HISS_TAIL_NOTE = hiss_note(
	[
		[500, 1500, 1.5],
		[1500, 4000, 0.5],
		[4000, 5500, -2.8],
		[5500, 7000, -5.6],
		[7000, 8250, -8.1],
		[8250, 10_000, -13.7],
	],
	[
		[0, 0],
		[2, 0.45],
		[50, 0.38],
		[80, 0.33],
		[180, 0.2],
		[280, 0.17],
		[360, 0.12],
		[480, 0.09],
		[640, 0.06],
		[860, 0.04],
		[905, 0.2],
		[930, 0.06],
		[990, 0],
	],
	320,
)
const HISS_CHIP: ReadonlyArray<ChipNote> = [HISS_BURST_NOTE, HISS_TAIL_NOTE].map((note) => ({
	note,
	blocks: 0,
	top: HISS_TOP,
}))

const run_board_sound_codec_cue_hiss = { HISS_CHIP }

export { run_board_sound_codec_cue_hiss }
