import { run_board_sound_codec_instruments_common } from './run-board-sound-codec-instruments-common'
import type { ChipNote } from './run-board-sound-codec-spu'
import type { Knot } from './run-board-sound-trace'

// The codec's CONFIRM cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const {
	CONFIRM_PITCH,
	CONFIRM_RATE,
	CONFIRM_LOOP,
	CONFIRM_AT,
	CONFIRM_LOCK_RATE,
	CONFIRM_RIP_LINES,
} = run_board_sound_codec_instruments_common
const CONFIRM_RIP_ENVELOPE: ReadonlyArray<Knot> = [
	[0, 0],
	[1, 1],
	[3, 0.63],
	[60, 0.63],
	[100, 0.5],
	[150, 0.4],
	[181, 0.35],
	[183, 0.018],
	[195, 0.01],
	[215, 0.0063],
	[228, 0.0018],
	[232, 0],
]
const CONFIRM_RIP_CHIP: ReadonlyArray<ChipNote> = [
	{
		note: {
			instrument: { rate: CONFIRM_LOCK_RATE, pitch: CONFIRM_PITCH, harmonics: CONFIRM_RIP_LINES },
			length: CONFIRM_RIP_ENVELOPE.at(-1)?.[0] ?? 0,
			gain: 1,
			envelope: CONFIRM_RIP_ENVELOPE,
			at: CONFIRM_AT,
		},
		blocks: (CONFIRM_LOOP * CONFIRM_LOCK_RATE) / CONFIRM_RATE,
		feedback: [],
	},
]

const run_board_sound_codec_cue_confirm = { CONFIRM_RIP_CHIP }

export { run_board_sound_codec_cue_confirm }
