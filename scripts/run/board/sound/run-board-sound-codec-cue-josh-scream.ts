import { run_board_sound_codec_cue_josh } from './run-board-sound-codec-cue-josh'
import type { Resonance, Utterance } from './run-board-sound-formant'
import type { Knot } from './run-board-sound-trace'

// The codec's JOSH_SCREAM cue as a console instrument (`run-board-sound-codec-instruments.ts` →
// `CHIPS`): SOUND 3's game over cry, the long call. SOUND 1's "Josh!" (`run-board-sound-codec-cue-josh.ts`)
// as it is, its /dʒ/, formants, effort and /ʃ/ (the user, 2026-12-13: keep SOUND 1's voice and
// pronunciation, derive from it), its vowel held as the game over's long "SNAAAKE!" holds its own
// (AdAHlyDIV2Y 3.35 s, over its GAME OVER screen): every knot of the vowel's body stretched by `HOLD`, the
// onset and the word's end as SOUND 1 has them. Its pitch is the long cry's: a quick rise to 460 Hz as the
// voice opens, down to 400 Hz and held there, then falling away as the voice fades out; never a
// continuous rise.

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { JOSH, voice_chip } = run_board_sound_codec_cue_josh

// SOUND 1's vowel body, full voice to the vowel's turn into /ʃ/, and how much longer the long cry holds it.
const HOLD = { from: 85, to: 220, added: 340 }

// SOUND 1's time `at` on the long cry: as it is before the vowel's body, stretched through it, moved on
// after it.
function held(at: number): number {
	if (at <= HOLD.from) return at
	if (at >= HOLD.to) return at + HOLD.added

	return HOLD.from + ((at - HOLD.from) * (HOLD.to - HOLD.from + HOLD.added)) / (HOLD.to - HOLD.from)
}

function held_knots(knots: ReadonlyArray<Knot>): ReadonlyArray<Knot> {
	return knots.map(([at, value]) => [held(at), value])
}

function held_resonance(resonance: Resonance): Resonance {
	return { ...resonance, hz: held_knots(resonance.hz), level: held_knots(resonance.level) }
}

const JOSH_SCREAM: Utterance = {
	...JOSH,
	pitch: [
		[0, 390],
		[60, 390],
		[100, 460],
		[140, 430],
		[200, 402],
		[340, 405],
		[420, 398],
		[480, 385],
		[560, 358],
		[630, 340],
		[740, 330],
	],
	voicing: held_knots(JOSH.voicing),
	formants: JOSH.formants.map((formant) => held_resonance(formant)),
	frication: JOSH.frication.map((noise) => held_resonance(noise)),
	seed: 1986,
}

const JOSH_SCREAM_CHIP = voice_chip(JOSH_SCREAM, 400)

export const run_board_sound_codec_cue_josh_scream = { JOSH_SCREAM, JOSH_SCREAM_CHIP }
