import { run_board_sound_dtmf } from './run-board-sound-dtmf'
import { run_board_sound_wav } from './run-board-sound-wav'

// The flux theme's typing sound — Doc keying the time circuits, looped while the opening and the
// header's notice and now rows type. Its presses are his three keying passes in the Twin Pines scene,
// in order (ljlqltAzzKE 20.26, 24.97 and 30.83 s; FWG3Dfss3Jc 230.68 s on, the same audio): each press's
// key and how long it is held, read off the keypad tones on the clip (scratch `dtmf.mjs`). The WAV holds
// pass 1, 2 and 3 once, one press every `LETTERS_PER_PRESS` letters, and loops, so press k sounds at
// letter k × `LETTERS_PER_PRESS` and the cycle runs 1 → 2 → 3 → 1. The press pace is the user's: one
// press every two letters, faster than the passes' own gaps (the user's direction, 2026-12-06). A held
// press longer than its unit is cut at the unit's end.

const NAME = 'keypad-passes'
// The bttf opening line: the theme row's `intro.line` reads it here, so the typed line stays one
// source (the theme table imports this module, so it cannot read the table).
const LINE = "Roads? Where we're going, we don't need roads."
const LETTERS_PER_PRESS = 2
// The row tone sits under the column tone on the clip (ljlqltAzzKE 20.97 s).
const ROW_SHARE = 0.32

/* eslint-disable @typescript-eslint/no-magic-numbers -- the passes are measured numbers */

// The loop at the board's typing reference (`theme-sound.md` → "Loudness"), so the typed end and the
// row's sounds are not drowned by it: a press's two tones peak at `PEAK` × (1 + `ROW_SHARE`) / 2.
const TYPING_PEAK = 0.14
const GAIN = (TYPING_PEAK * 2) / (run_board_sound_dtmf.PEAK * (1 + ROW_SHARE))

// A press: its key and how long it is held.
type Press = readonly [key: string, ms: number]

const PASSES: ReadonlyArray<ReadonlyArray<Press>> = [
	[
		['5', 70],
		['3', 160],
		['6', 220],
		['9', 180],
	],
	[
		['8', 70],
		['7', 150],
		['0', 120],
		['8', 100],
		['5', 100],
	],
	[
		['3', 60],
		['6', 60],
		['7', 110],
		['1', 70],
		['1', 110],
	],
]

// One unit: the press's beep, then silence to the unit's end. A unit shorter than the press ends the
// beep at the unit's end through its release, never mid-wave, so every unit and the loop's seam meet at
// silence.
function unit_of([key, ms]: Press, unit_ms: number): Array<number> {
	const beep = run_board_sound_dtmf.beep(key, Math.min(ms, unit_ms), ROW_SHARE)

	return run_board_sound_dtmf.silence(unit_ms).map((_, index) => (beep[index] ?? 0) * GAIN)
}

// The three passes' presses, a unit of `LETTERS_PER_PRESS` letters each, as 16-bit samples.
function typing_samples(letter_ms: number): Int16Array {
	const unit_ms = letter_ms * LETTERS_PER_PRESS

	return run_board_sound_dtmf.pcm(PASSES.flat().flatMap((press) => unit_of(press, unit_ms)))
}

// The typing WAV's path at the theme's letter pace; `undefined` when it cannot be written.
function typing_wav(letter_ms: number, directory?: string): string | undefined {
	return run_board_sound_wav.resolved_samples(
		{
			name: NAME,
			key: String(letter_ms),
			sample_rate: run_board_sound_dtmf.SAMPLE_RATE,
			render: () => typing_samples(letter_ms),
		},
		directory,
	)
}

const run_board_sound_keypad = { LETTERS_PER_PRESS, LINE, PASSES, typing_samples, typing_wav }

export { run_board_sound_keypad }
