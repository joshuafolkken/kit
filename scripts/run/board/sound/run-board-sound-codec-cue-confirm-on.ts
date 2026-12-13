import type { Note } from './run-board-sound-codec-console'
import {
	run_board_sound_codec_instruments_common,
	type Fold,
	type Line,
} from './run-board-sound-codec-instruments-common'
import type { ChipNote } from './run-board-sound-codec-spu'
import type { Knot } from './run-board-sound-trace'

// The codec's CONFIRM_ON cue as console instruments (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const {
	amplitude,
	CONFIRM_PITCH,
	CONFIRM_RATE,
	CONFIRM_LOOP,
	CONFIRM_AT,
	CONFIRM_RIP_LINES,
	rip_imaged,
	rip_coded,
} = run_board_sound_codec_instruments_common

// A confirm sample's lines: each harmonic of the tone folded under half the 22.05 kHz rate (its multiple
// of the pitch and its level).
function confirm_lines(folds: ReadonlyArray<Fold>): Array<Line> {
	return folds.map(function folded([harmonic, database]): Line {
		const hz = (harmonic * CONFIRM_PITCH) % CONFIRM_RATE

		return [Math.min(hz, CONFIRM_RATE - hz) / CONFIRM_PITCH, amplitude(database)]
	})
}

// The ping's 7.05 kHz line in the rip's sample over its body (the 4th harmonic's 0.588 at 0.6).
const CONFIRM_ON_LINE = 0.35

// A part of the confirm as the codec comes on: a looped sample of `folds` (dB re the ping's 7.05 kHz
// line, folded as `confirm_lines` folds them) with their images at the rips' level, coded as the rips
// are, on `envelope` (dB re the ping's 7.05 kHz line, from silence and back to it) from `at` ms.
function confirm_on_part(
	folds: ReadonlyArray<Fold>,
	envelope: ReadonlyArray<Knot>,
	at: number,
): ChipNote {
	const knots = envelope.map(([ms, database]): Knot => [ms, CONFIRM_ON_LINE * amplitude(database)])
	const end = envelope.at(-1)?.[0] ?? 0
	const note: Note = {
		instrument: { pitch: CONFIRM_PITCH, harmonics: [] },
		length: end + 1,
		gain: 1,
		envelope: [[0, 0], ...knots, [end + 1, 0]],
		at,
	}

	return rip_coded({ note, blocks: CONFIRM_LOOP }, rip_imaged(confirm_lines(folds), CONFIRM_PITCH))
}

// The confirm as the codec comes on in the family of the approved confirm (uTocTDcE0PY 10.505 s;
// scratch c11 `lines.ts`, 2026-12-10). The rip has the ping alone (CONFIRM_RIP_CHIP), so the ping is
// the rip's sample, cut as this clip's ping is at CONFIRM_ON_CUT ms; the ring-out after it is this
// clip's, which the rip lacks: its lines that stand 6 dB or more over the scene's music (every fold of
// harmonics 1-11 up to 9.69 kHz, 10-30 dB over the music between them), each at its median over the
// ring in dB re the ping's 7.05 kHz line, on one envelope; the 9.69 kHz fold of the 7th swelling alone
// first as the ping cuts. Both in the rips' coding (`rip_imaged`, `rip_coded`); let down before the
// dial's first select.
const CONFIRM_ON_CUT = 100
const CONFIRM_ON_PING: ReadonlyArray<Knot> = [
	[0, 0],
	[1, 1],
	[3, 0.63],
	[60, 0.63],
	[CONFIRM_ON_CUT - 3, 0.51],
	[CONFIRM_ON_CUT, 0],
]
const CONFIRM_ON_SWELL_AT = 62
const CONFIRM_ON_SWELL: ReadonlyArray<Knot> = [
	[10, -18],
	[23, -15],
	[33, -10.5],
	[78, -10.5],
	[88, -14],
	[103, -30],
]
const CONFIRM_ON_RING_AT = 85
const CONFIRM_ON_RING: ReadonlyArray<Fold> = [
	[1, -29],
	[11, -23],
	[2, -24],
	[10, -23],
	[3, -21],
	[9, -29],
	[4, -18],
	[8, -27],
	[5, -25],
	[7, -18],
]
const CONFIRM_ON_RING_LEVELS: ReadonlyArray<Knot> = [
	[25, 1],
	[215, 0],
	[282, -2.5],
	[342, -4],
	[402, -7],
	[522, -7],
	[582, -10],
	[615, -12],
]
const CONFIRM_ON_RIP_CHIP: ReadonlyArray<ChipNote> = [
	rip_coded(
		{
			note: {
				instrument: { pitch: CONFIRM_PITCH, harmonics: [] },
				length: CONFIRM_ON_CUT,
				gain: 1,
				envelope: CONFIRM_ON_PING,
				at: CONFIRM_AT,
			},
			blocks: CONFIRM_LOOP,
		},
		CONFIRM_RIP_LINES,
	),
	confirm_on_part([[7, 0]], CONFIRM_ON_SWELL, CONFIRM_AT + CONFIRM_ON_SWELL_AT),
	confirm_on_part(CONFIRM_ON_RING, CONFIRM_ON_RING_LEVELS, CONFIRM_AT + CONFIRM_ON_RING_AT),
]

const run_board_sound_codec_cue_confirm_on = { CONFIRM_ON_RIP_CHIP }

export { run_board_sound_codec_cue_confirm_on }
