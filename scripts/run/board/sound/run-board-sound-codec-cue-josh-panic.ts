import { run_board_sound_codec_cue_josh } from './run-board-sound-codec-cue-josh'
import type { Utterance } from './run-board-sound-formant'

// The codec's JOSH_PANIC cue as a console instrument (`run-board-sound-codec-instruments.ts` →
// `CHIPS`): SOUND 2's game over cry, the urgent call. SOUND 1's "Josh!" (`run-board-sound-codec-cue-josh.ts`)
// as it is, its /dʒ/, formants, effort and timing (the user, 2026-12-13: keep SOUND 1's voice and
// pronunciation, derive from it), sung on the game over's short urgent "Snake?!" (AdAHlyDIV2Y 2.47 s,
// over its GAME OVER screen): its voice about as long as SOUND 1's vowel, higher, 390 Hz from the voice's
// onset, sagging to 370 Hz across the vowel and falling away at its end.

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { JOSH, voice_chip } = run_board_sound_codec_cue_josh

const JOSH_PANIC: Utterance = {
	...JOSH,
	pitch: [
		[0, 390],
		[60, 390],
		[120, 388],
		[200, 372],
		[260, 345],
		[400, 320],
	],
	seed: 1985,
}

const JOSH_PANIC_CHIP = voice_chip(JOSH_PANIC, 380)

export const run_board_sound_codec_cue_josh_panic = { JOSH_PANIC, JOSH_PANIC_CHIP }
