import type { ChipNote } from './run-board-sound-codec-spu'
import { run_board_sound_formant, type Utterance } from './run-board-sound-formant'

// The codec's JOSH cue as a console instrument (`run-board-sound-codec-instruments.ts` → `CHIPS`).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

// The game over's cry (Metal Gear Solid, l-IY1zkMbXM 72.93-73.42 s, Snake's cry as he falls, before the
// whine at 73.70 s), in our own word: "Josh!", shouted in panic. The cry measured on that clip, over the
// stage's music before it (72.80-72.91 s): a broadband rush at 72.93-73.00 s, loudest at 3-4.5 kHz,
// then the voice 73.02-73.42 s; its strongest lines 1.2-2 kHz, 6 dB over 300-700 Hz (a bright,
// pressed voice; 2-3 kHz 10 dB and 3-4.5 kHz 19 dB under 1.2-2 kHz); its loudest resonance 1313 Hz to
// 73.17 s, moving to 1078 Hz by 73.30 s and to 1406 Hz after (the vowel's F2, not its pitch); its pitch
// near 330 Hz and still near 352 Hz at 73.26-73.42 s (lines 352, 703 and 1406 Hz), held high, not
// falling. Here the word as a source-filter voice (`run-board-sound-formant.ts`): a pressed, uneven
// voice (a short glottal close, jitter, shimmer, breath) on that pitch, rising into the vowel and held;
// the word short, as the cry. /dʒ/ as an affricate: a silent closure, a sharp broadband burst, a short
// hush of frication, then the voice, its formants gliding in fast, with no voicing before the burst (a
// voice under the closure is heard as a nasal and a glide, /ɲj/); /ʃ/ after the vowel.
// The vowel's F2 on the clip's loudest resonance (1320 easing to 1250 Hz), over F1 as the clip's
// balance has it. Filled in where the clip shows nothing (a gap, chosen): the shouted vowel's other
// formants (F1 760, F3 2500, F4 3500 Hz; a shout opens the jaw, raising F1 from a spoken /ɒ/'s 570),
// the voice's rise from 300 Hz into the held pitch, their glides from
// /dʒ/ and into /ʃ/ by the palato-alveolar locus (F2 about 1800 Hz), the onset's timings, the noise bands
// (/dʒ/ 2-4 kHz, /ʃ/ 2.5-6 kHz) and their levels against the vowel, and the voice's effort.
// One one-shot sample at 22 050 Hz, a PS1 voice sample's rate, so /ʃ/'s band fits under half of it,
// coded as the console's ADPCM; its room: `run-board-sound-palettes-codec.ts` → `josh_cry`.
const JOSH_RATE = 22_050
// /dʒ/: the closure's end (the burst), the voice's onset and the frication's end; then the vowel at
// full voice and its end, and the /ʃ/: their times into the word.
const ONSET = { burst: 15, voice: 60, hush: 70 }
const VOWEL = { full: 85, to: 290 }
const SH = { from: 260, to: 400 }
const FRICATION_HZ = 3000
const SH_HZ = 3900
// The noise bands against the vowel: a wide band passes far more of the noise than a formant passes of
// the voice, so the noise is brought down until /ʃ/ sits under the vowel as speech has it.
const NOISE = 0.07
const SH_LEVEL = 0.35 * NOISE

const JOSH: Utterance = {
	rate: JOSH_RATE,
	pitch: [
		[0, 300],
		[ONSET.voice, 300],
		[130, 355],
		[230, 350],
		[SH.to, 320],
	],
	voicing: [
		[0, 0],
		[ONSET.voice, 0],
		[VOWEL.full, 1],
		[220, 0.9],
		[SH.from, 0.55],
		[VOWEL.to, 0],
	],
	effort: { close: 0.07, jitter: 0.02, shimmer: 0.12, breath: 0.08 },
	formants: [
		{
			hz: [
				[0, 420],
				[ONSET.voice, 420],
				[95, 760],
				[220, 740],
				[VOWEL.to, 450],
			],
			width: 130,
			level: [[0, 0.7]],
		},
		{
			hz: [
				[0, 1800],
				[ONSET.voice, 1750],
				[105, 1320],
				[200, 1250],
				[VOWEL.to, 1700],
			],
			width: 150,
			level: [[0, 1.6]],
		},
		{
			hz: [
				[0, 2600],
				[105, 2500],
				[VOWEL.to, 2600],
			],
			width: 200,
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
			hz: [[0, FRICATION_HZ]],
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
			hz: [[0, SH_HZ]],
			width: 3500,
			level: [
				[0, 0],
				[SH.from, 0],
				[SH.from + 35, SH_LEVEL],
				[SH.to - 50, SH_LEVEL * 0.85],
				[SH.to, 0],
			],
		},
	],
	seed: 1984,
}

// A cry as a chip note: `utterance` rendered by the formant voice as the instrument's one-shot wave at
// its own rate (coded as the console's ADPCM by the SPU, `run-board-sound-codec-spu.ts` →
// `wave_sampled`), `pitch` its held pitch (Hz), played whole at full level.
function voice_chip(utterance: Utterance, pitch: number): ReadonlyArray<ChipNote> {
	const length = run_board_sound_formant.length_ms(utterance)

	return [
		{
			note: {
				instrument: {
					rate: utterance.rate,
					pitch,
					harmonics: [],
					wave: () => run_board_sound_formant.spoken(utterance),
				},
				length,
				gain: 1,
				envelope: [
					[0, 1],
					[length, 1],
				],
			},
			blocks: 0,
		},
	]
}

const JOSH_CHIP = voice_chip(JOSH, 330)

const run_board_sound_codec_cue_josh = { JOSH, JOSH_CHIP, JOSH_RATE, NOISE, SH_LEVEL, voice_chip }

export { run_board_sound_codec_cue_josh }
