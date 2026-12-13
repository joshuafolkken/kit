import { run_board_sound_codec_cue_josh } from './run-board-sound-codec-cue-josh'
import type { Utterance } from './run-board-sound-formant'

// The codec's JOSH_SCREAM cue as a console instrument (`run-board-sound-codec-instruments.ts` →
// `CHIPS`): SOUND 3's game over cry, a long "Josh!" held on its vowel, the user's "screamed long" take on SOUND 1's cry
// (`run-board-sound-codec-cue-josh.ts`, the user, 2026-12-13). Our own design, no clip: SOUND 1's /dʒ/
// (a silent closure, a sharp burst, a short hush, then the voice; no voicing before the burst), the
// vowel held 1.3 s, its pitch rising from 300 Hz to 470 Hz and falling to 340 Hz, with a 5.6 Hz
// vibrato of 2.5% either way through the held vowel; the effort rising to the peak (louder voicing, the
// jaw opening, F1 760 to 850 Hz, a strained breath noise under it), then the vowel fading into a long,
// fading /ʃ/.

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { JOSH_RATE, NOISE, SH_LEVEL, voice_chip } = run_board_sound_codec_cue_josh

const ONSET = { burst: 15, voice: 60, hush: 75 }
// The vowel at full voice, its loudest (the effort's peak), its fading and its end.
const VOWEL = { full: 110, peak: 800, fading: 1250, to: 1380 }
const SH = { from: 1330, to: 1620 }
const STRAIN_HZ = 2800

const JOSH_SCREAM: Utterance = {
	rate: JOSH_RATE,
	// The contour rising to its top and falling, the vibrato's turns laid on it through the held vowel,
	// each a half period of the vibrato after the last.
	pitch: [
		[0, 300],
		[ONSET.voice, 300],
		[200, 360],
		[400, 426],
		[490, 424],
		[580, 459],
		[670, 448],
		[760, 481],
		[850, 449],
		[940, 462],
		[1030, 419],
		[1120, 418],
		[1210, 375],
		[1300, 370],
		[VOWEL.to, 340],
		[SH.to, 310],
	],
	voicing: [
		[0, 0],
		[ONSET.voice, 0],
		[VOWEL.full, 0.8],
		[400, 0.92],
		[VOWEL.peak, 1],
		[1100, 1],
		[VOWEL.fading, 0.8],
		[SH.from, 0.45],
		[VOWEL.to, 0],
	],
	effort: { close: 0.065, jitter: 0.025, shimmer: 0.15, breath: 0.1 },
	formants: [
		{
			hz: [
				[0, 420],
				[ONSET.voice, 420],
				[120, 760],
				[VOWEL.peak, 850],
				[1200, 800],
				[VOWEL.to, 450],
			],
			width: 140,
			level: [[0, 0.7]],
		},
		{
			hz: [
				[0, 1800],
				[ONSET.voice, 1750],
				[130, 1320],
				[VOWEL.peak, 1300],
				[VOWEL.fading, 1250],
				[VOWEL.to, 1700],
			],
			width: 160,
			level: [[0, 1.6]],
		},
		{
			hz: [
				[0, 2600],
				[130, 2500],
				[VOWEL.peak, 2450],
				[VOWEL.to, 2600],
			],
			width: 220,
			level: [[0, 0.6]],
		},
		{
			hz: [[0, 3500]],
			width: 300,
			level: [[0, 0.3]],
		},
	],
	frication: [
		{
			hz: [[0, 3500]],
			width: 6000,
			level: [
				[0, 0],
				[ONSET.burst - 1, 0],
				[ONSET.burst, 1.2 * NOISE],
				[ONSET.burst + 6, 0.2 * NOISE],
				[ONSET.burst + 12, 0],
			],
		},
		{
			hz: [[0, 3000]],
			width: 2000,
			level: [
				[0, 0],
				[ONSET.burst + 3, 0],
				[ONSET.burst + 10, 0.6 * NOISE],
				[ONSET.voice, 0.4 * NOISE],
				[ONSET.hush, 0],
			],
		},
		{
			hz: [[0, STRAIN_HZ]],
			width: 3000,
			level: [
				[0, 0],
				[VOWEL.full, 0],
				[VOWEL.peak, 0.25 * NOISE],
				[1100, 0.3 * NOISE],
				[SH.from, 0],
			],
		},
		{
			hz: [[0, 3900]],
			width: 3500,
			level: [
				[0, 0],
				[SH.from, 0],
				[VOWEL.to, SH_LEVEL],
				[1480, SH_LEVEL * 0.8],
				[SH.to, 0],
			],
		},
	],
	seed: 1986,
}

const JOSH_SCREAM_CHIP = voice_chip(JOSH_SCREAM, 450)

const run_board_sound_codec_cue_josh_scream = { JOSH_SCREAM, JOSH_SCREAM_CHIP }

export { run_board_sound_codec_cue_josh_scream }
