import type { ChipNote } from './run-board-sound-codec-spu'
import type { Knot } from './run-board-sound-trace'

// The codec's BLACKOUT cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

// The NOTICE's blackout (Metal Gear Solid, Psycho Mantis's, EJoH7x13YZE 7.19 s): the game's sound cuts
// with its picture and what is left is the room's tail ringing on into the black, no sound of its own.
// Its lines measured over the blackout's first second: 110, 130, 200, 260 and 390 Hz at -3, -7, -8, 0
// and -1 dB against the loudest, all falling 26 dB a second. Here one looped sample on 10 Hz holding
// all five as its harmonics 11, 13, 20, 26 and 39 (BLACKOUT_LOOP: one 10 Hz cycle at 11.2 kHz), its
// envelope that fall from a short onset (ONSET_MS) to the blackout's end (BLACKOUT_MS), then let go.
const BLACKOUT_LOOP = 40
const BLACKOUT_RATE = 11_200
const BLACKOUT_MS = 1250
const ONSET_MS = 5
const RELEASE_MS = 10
const FALL_DB_PER_S = 26
const KNOT_MS = 125

// The fall's level `ms` after the onset: down FALL_DB_PER_S a second, exponentially.
function fallen(ms: number): number {
	return 10 ** ((-FALL_DB_PER_S * ms) / 1000 / 20)
}

// The envelope: up in ONSET_MS, the fall knotted every KNOT_MS to the blackout's end, then let go.
function blackout_envelope(): Array<Knot> {
	const steps = BLACKOUT_MS / KNOT_MS
	const fall = Array.from({ length: steps + 1 }, (_, index): Knot => {
		const ms = index * KNOT_MS

		return [Math.max(ONSET_MS, ms), fallen(ms)]
	})

	return [[0, 0], ...fall, [BLACKOUT_MS + RELEASE_MS, 0]]
}

const BLACKOUT_CHIP: ReadonlyArray<ChipNote> = [
	{
		note: {
			instrument: {
				rate: BLACKOUT_RATE,
				pitch: 10,
				harmonics: [
					[11, 0.708],
					[13, 0.447],
					[20, 0.398],
					[26, 1],
					[39, 0.891],
				],
			},
			length: BLACKOUT_MS + RELEASE_MS,
			gain: 1,
			envelope: blackout_envelope(),
		},
		blocks: BLACKOUT_LOOP,
	},
]

const run_board_sound_codec_cue_blackout = { BLACKOUT_CHIP }

export { run_board_sound_codec_cue_blackout }
