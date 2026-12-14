import type { ChipNote } from './run-board-sound-codec-spu'
import type { Knot } from './run-board-sound-trace'

// The codec's PO cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

// The "pō" before Psycho Mantis's blackout (Metal Gear Solid, EJoH7x13YZE 6.525-7.300 s): one steady
// tone at 779.4 Hz, keyed on hard (full within ONSET_MS), held flat (±0.8 dB) and cut hard with the
// blackout after PO_MS, no tail of its own. Its other lines, each re the tone, over the scene's floor
// either side of it: h2 -39.6 dB, h3 -34.0 dB, h5 -40.5 dB; no noise of its own (the scene's ambience
// under it is no louder than before and after it). Here one looped sample on 1575/97 Hz holding the
// tone as its 48th harmonic (PO_LOOP: 97 blocks at 44.1 kHz, the tone 779.38 Hz), its upper lines
// raised by the SPU's interpolation loss so that the render meets the clip's within 0.5 dB.
const PO_LOOP = 97
const PO_CYCLES = 48
const PO_PITCH = (44_100 / 28 / PO_LOOP) * PO_CYCLES
const PO_MS = 775
const ONSET_MS = 5

const PO_ENVELOPE: ReadonlyArray<Knot> = [
	[0, 0],
	[ONSET_MS, 1],
	[PO_MS - ONSET_MS, 1],
	[PO_MS, 0],
]

const PO_CHIP: ReadonlyArray<ChipNote> = [
	{
		note: {
			instrument: {
				pitch: PO_PITCH,
				harmonics: [
					[1, 1],
					[2, 0.0118],
					[3, 0.0258],
					[5, 0.0131],
				],
			},
			length: PO_MS,
			gain: 1,
			envelope: PO_ENVELOPE,
		},
		blocks: PO_LOOP,
	},
]

const run_board_sound_codec_cue_po = { PO_CHIP }

export { run_board_sound_codec_cue_po }
