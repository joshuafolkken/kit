import { run_board_sound_codec_instruments_common } from './run-board-sound-codec-instruments-common'
import type { ChipNote } from './run-board-sound-codec-spu'
import type { Knot } from './run-board-sound-trace'

// The codec's ALERT_WHINE cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { hiss_note, skirted } = run_board_sound_codec_instruments_common

// The alert's whine right after its sting, three keys under the alert music (Metal Gear Solid,
// JjPpX1g1juo 76.94-78.35 s, its keys at 76.94, 77.35 and 77.84 s; NnLBZFgFhZY 32.81 s holds the same
// uneven spacing, its holds from 32.95, 33.37 and 33.90 s). Each key glides up near straight from its
// own start (KEYS: `from` Hz over `glide` ms to `to` Hz), then holds to `hold_end` swelling by
// `swell_from`; the first two let go at once, the last over its short tail (LAST_TAIL). Its lines
// measured on the holds: h2 -6.3 dB, h3 -6.9 dB. Rough as the clip's lines are: each line keeps its
// level and gains a skirt (WHINE_ROUGH) one and two loop cycles off it, 14 and 16 dB under it, the
// render's sidebands at the clip's 60 and 150 Hz either side of the line (the plain chip's 23 and
// 37 dB; the outer ones raised to the clip's on the user's ear, 2026-12-13: a little noisier), and a
// noise floor under the lines (WHINE_FLOOR). One looped sample keyed three times (WHINE_LOOP: 42 cycles
// of 2646 Hz at 44.1 kHz, its loop 63 Hz).
const WHINE_LOOP = 25
const WHINE_PITCH = 2646
const LOOP_HZ = 63
const LET_GO_MS = 20

interface Key {
	at: number
	from: number
	to: number
	glide: number
	hold_end: number
	swell_from: number
}

const KEYS: ReadonlyArray<Key> = [
	{ at: 0, from: 1165, to: 2622, glide: 120, hold_end: 400, swell_from: 0.5 },
	{ at: 410, from: 1880, to: 2646, glide: 140, hold_end: 450, swell_from: 0.63 },
	{ at: 900, from: 1700, to: 2646, glide: 150, hold_end: 360, swell_from: 0.7 },
]
const LAST_TAIL: ReadonlyArray<Knot> = [
	[30, 0.22],
	[100, 0.12],
	[200, 0],
]

const WHINE_ROUGH = {
	keep: 1,
	skirt: [
		[LOOP_HZ, 0.2],
		[LOOP_HZ + LOOP_HZ, 0.165],
	],
} as const

// The floor under the lines: flat noise from 2.4 to 10.2 kHz, steep at both edges, as the clip's floor
// between the lines on the holds (NnLBZFgFhZY 33.45-34.40 s: flat 2.4-10.2 kHz, 20 dB under the line in
// a 40 Hz band; under it the alert music fills 3-7 kHz alike, the floor 7-10 dB over the music's above
// 7.5 kHz). Here 8 dB under the clip's floor, a moderate step past the lines alone (the user,
// 2026-12-13: a little noisier), each key's own on that key's envelope.
const WHINE_FLOOR = {
	spectrum: [[2400, 10_200, 0]],
	gain: 4,
} as const

// A key's envelope: up at once, on through the glide, swelling over the hold, then let go — at once
// before the next key, over LAST_TAIL after the last.
function whine_envelope(key: Key, is_last: boolean): Array<Knot> {
	const { glide, hold_end, swell_from } = key
	const tail = is_last ? LAST_TAIL : [[LET_GO_MS, 0] satisfies Knot]

	return [
		[0, 0],
		[10, 0.45],
		[glide, swell_from],
		[hold_end, 1],
		...tail.map(([ms, level]): Knot => [hold_end + ms, level]),
	]
}

function whine_key(key: Key, index: number): ChipNote {
	const envelope = whine_envelope(key, index === KEYS.length - 1)
	const lines = [
		[1, 1],
		[2, 0.484],
		[3, 0.452],
	] as const

	return {
		note: {
			instrument: {
				pitch: WHINE_PITCH,
				harmonics: lines.flatMap((line) => skirted(line, WHINE_PITCH, WHINE_ROUGH)),
			},
			length: envelope.at(-1)?.[0] ?? 0,
			gain: 1,
			envelope,
			speed: [
				[0, key.from / WHINE_PITCH],
				[key.glide, key.to / WHINE_PITCH],
			],
			at: key.at,
		},
		blocks: WHINE_LOOP,
	}
}

// A key's floor: one-shot ADPCM noise on the key's own envelope, from `at`.
function whine_floor(key: Key, index: number): ChipNote {
	const envelope = whine_envelope(key, index === KEYS.length - 1)

	return {
		note: { ...hiss_note(WHINE_FLOOR.spectrum, envelope, key.at), gain: WHINE_FLOOR.gain },
		blocks: 0,
	}
}

const ALERT_WHINE_CHIP: ReadonlyArray<ChipNote> = KEYS.flatMap((key, index) => [
	whine_key(key, index),
	whine_floor(key, index),
])

const run_board_sound_codec_cue_alert_whine = { ALERT_WHINE_CHIP }

export { run_board_sound_codec_cue_alert_whine }
