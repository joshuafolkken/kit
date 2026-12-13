import type { ChipNote } from './run-board-sound-codec-spu'
import { run_board_sound_formant, type Utterance } from './run-board-sound-formant'

// The codec's JOSH cue as a console instrument (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

// The game over's cry (Metal Gear Solid, l-IY1zkMbXM 72.97-73.55 s, Snake's cry as he falls, before the
// whine at 73.70 s), in our own word: "Josh!", a man exclaiming, its pitch falling. The cry measured on
// that clip, under the stage's music: a hit at 72.97 s, then the voice from 73.07 s, its harmonics 4, 5
// and 8 standing over the music (1300, 1625 and 2600 Hz), so its pitch near 330 Hz, held to 73.22 s and
// falling to 250 Hz by 73.45 s, its loudest resonance 1300 Hz falling to 1000 Hz with it, a ringing
// tail to about 73.70 s; its top line near 2.7 kHz (the music above it). Here the word as a source-
// filter voice (`run-board-sound-formant.ts`): the cry's pitch track and length on the vowel, which
// opens with /dʒ/ (a burst, then a voiced hush as the voice comes up) and closes on /ʃ/.
// Filled in where the clip shows nothing (a gap, chosen): the vowel /ɒ/'s formants as a man's (F1 570,
// F2 950, F3 2450 Hz), their glides from /dʒ/ and into /ʃ/ by the palato-alveolar locus (F2 about
// 1800 Hz), the noise bands (/dʒ/ near 2.8 kHz, /ʃ/ 2.5-6 kHz) and their levels against the vowel.
// One one-shot sample at 22 050 Hz, a PS1 voice sample's rate, so /ʃ/'s band fits under half of it,
// coded as the console's ADPCM; its room: `run-board-sound-palettes-codec.ts` → `josh_cry`.
const JOSH_RATE = 22_050
// The /dʒ/ burst, the voiced hush, the vowel (as long as the cry's voice) and the /ʃ/: their times
// into the word.
const VOWEL = { from: 70, held: 220, to: 450 }
const SH = { from: 420, to: 640 }
const FRICATION_HZ = 2800
const SH_HZ = 3900
// The noise bands against the vowel: a wide band passes far more of the noise than a formant passes of
// the voice, so the noise is brought down until /ʃ/ sits under the vowel as speech has it.
const NOISE = 0.07
const SH_LEVEL = 0.35 * NOISE

const JOSH: Utterance = {
	rate: JOSH_RATE,
	pitch: [
		[0, 280],
		[VOWEL.from, 330],
		[VOWEL.held, 330],
		[VOWEL.to, 250],
		[SH.to, 240],
	],
	voicing: [
		[0, 0],
		[10, 0.12],
		[60, 0.35],
		[100, 1],
		[300, 0.85],
		[SH.from, 0.45],
		[VOWEL.to + 20, 0],
	],
	formants: [
		{
			hz: [
				[0, 280],
				[VOWEL.from, 350],
				[130, 570],
				[400, 560],
				[460, 380],
			],
			width: 90,
			level: [[0, 1]],
		},
		{
			hz: [
				[0, 1900],
				[VOWEL.from, 1750],
				[150, 950],
				[380, 1000],
				[460, 1700],
			],
			width: 110,
			level: [[0, 0.8]],
		},
		{
			hz: [
				[0, 2650],
				[150, 2450],
				[460, 2550],
			],
			width: 160,
			level: [[0, 0.4]],
		},
	],
	frication: [
		{
			hz: [[0, 3000]],
			width: 3000,
			level: [
				[0, 0],
				[1, 0.6 * NOISE],
				[12, 0.15 * NOISE],
				[20, 0],
			],
		},
		{
			hz: [[0, FRICATION_HZ]],
			width: 2000,
			level: [
				[0, 0],
				[10, 0.25 * NOISE],
				[60, 0.18 * NOISE],
				[90, 0],
			],
		},
		{
			hz: [[0, SH_HZ]],
			width: 3500,
			level: [
				[0, 0],
				[SH.from, 0],
				[SH.from + 50, SH_LEVEL],
				[SH.to - 60, SH_LEVEL * 0.85],
				[SH.to, 0],
			],
		},
	],
	seed: 1984,
}

const JOSH_CHIP: ReadonlyArray<ChipNote> = [
	{
		note: {
			instrument: {
				rate: JOSH_RATE,
				pitch: 330,
				harmonics: [],
				wave: () => run_board_sound_formant.spoken(JOSH),
			},
			length: SH.to,
			gain: 1,
			envelope: [
				[0, 1],
				[SH.to, 1],
			],
		},
		blocks: 0,
	},
]

const run_board_sound_codec_cue_josh = { JOSH, JOSH_CHIP }

export { run_board_sound_codec_cue_josh }
