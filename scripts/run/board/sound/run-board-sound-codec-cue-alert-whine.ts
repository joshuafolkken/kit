import type { ChipNote } from './run-board-sound-codec-spu'
import type { Knot } from './run-board-sound-trace'

// The codec's ALERT_WHINE cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

// The alert's whine after its sting (Metal Gear Solid, NnLBZFgFhZY 32.81-34.50 s, under the alert
// music; the same three at JjPpX1g1juo 76 s): three keys KEY_MS apart, each gliding up from 1860 Hz to
// 2646 Hz over GLIDE_MS, near straight, then held to HOLD_END_MS swelling 5 dB; the last let go over
// TAIL_MS. Its
// lines measured on the hold: 2646.4 Hz, h2 -6.3 dB, h3 -6.9 dB. One looped sample keyed three times
// (WHINE_LOOP: 42 cycles of 2646 Hz at 44.1 kHz).
const WHINE_LOOP = 25
const KEY_MS = 470
const KEYS = 3
const GLIDE_MS = 140
const HOLD_END_MS = 440
const LET_GO_MS = 20
const TAIL_MS = 400
const START = 1860 / 2646
const SWELL_FROM = 0.56

const WHINE_SPEED: ReadonlyArray<Knot> = [
	[0, START],
	[GLIDE_MS, 1],
]

// A key's envelope: up at once, on through the glide, swelling over the hold, then let go — quickly
// before the next key, over TAIL_MS after the last.
function whine_envelope(is_last: boolean): Array<Knot> {
	const end = HOLD_END_MS + (is_last ? TAIL_MS : LET_GO_MS)

	return [
		[0, 0],
		[10, 0.45],
		[GLIDE_MS, SWELL_FROM],
		[HOLD_END_MS, 1],
		...(is_last ? [[HOLD_END_MS + TAIL_MS / 4, 0.3] satisfies Knot] : []),
		[end, 0],
	]
}

function whine_key(index: number): ChipNote {
	const envelope = whine_envelope(index === KEYS - 1)

	return {
		note: {
			instrument: {
				pitch: 2646,
				harmonics: [
					[1, 1],
					[2, 0.484],
					[3, 0.452],
				],
			},
			length: envelope.at(-1)?.[0] ?? 0,
			gain: 1,
			envelope,
			speed: WHINE_SPEED,
			at: index * KEY_MS,
		},
		blocks: WHINE_LOOP,
	}
}

const ALERT_WHINE_CHIP: ReadonlyArray<ChipNote> = Array.from({ length: KEYS }, (_, index) =>
	whine_key(index),
)

const run_board_sound_codec_cue_alert_whine = { ALERT_WHINE_CHIP }

export { run_board_sound_codec_cue_alert_whine }
