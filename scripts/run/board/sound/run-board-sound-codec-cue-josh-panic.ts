import { run_board_sound_codec_cue_josh } from './run-board-sound-codec-cue-josh'
import type { Utterance } from './run-board-sound-formant'

// The codec's JOSH_PANIC cue as a console instrument (`run-board-sound-codec-instruments.ts` →
// `CHIPS`): SOUND 2's game over cry, "Jo— Josh!", the user's "panicked" take on SOUND 1's cry
// (`run-board-sound-codec-cue-josh.ts`, the user, 2026-12-13). Our own design, no clip: SOUND 1's word
// and its /dʒ/ (a silent closure, a sharp burst, a short hush, then the voice; no voicing before the
// burst), stammered: a first "Jo" cut short by a glottal stop, a fresh closure, then the whole word,
// quicker than SOUND 1's. Higher (380-480 Hz against 300-355), the jaw wider (F1 800 against 760), the
// voice more uneven and breathier (jitter, shimmer, breath) and pressed harder (a shorter close).

/* eslint-disable @typescript-eslint/no-magic-numbers -- an instrument is its numbers */

const { JOSH_RATE, NOISE, SH_LEVEL, voice_chip } = run_board_sound_codec_cue_josh

// The stammered "Jo": its burst, the voice's onset, the frication's end, full voice, then the voice
// cut at `cut` and shut by `shut`.
const FIRST = { burst: 8, voice: 40, hush: 48, full: 58, cut: 150, shut: 165 }
// The whole word after a fresh closure: its burst, onset, frication's end, full voice and the vowel's
// end, then its /ʃ/.
const SECOND = { burst: 215, voice: 245, hush: 253, full: 265, to: 420 }
const SH = { from: 395, to: 520 }

const JOSH_PANIC: Utterance = {
	rate: JOSH_RATE,
	pitch: [
		[0, 380],
		[FIRST.voice, 380],
		[100, 440],
		[FIRST.cut, 450],
		[SECOND.burst, 420],
		[SECOND.voice, 420],
		[300, 480],
		[380, 470],
		[SH.to, 420],
	],
	voicing: [
		[0, 0],
		[FIRST.voice, 0],
		[FIRST.full, 1],
		[140, 0.95],
		[FIRST.shut, 0],
		[SECOND.voice, 0],
		[SECOND.full, 1],
		[360, 0.95],
		[SH.from, 0.55],
		[SECOND.to, 0],
	],
	effort: { close: 0.06, jitter: 0.035, shimmer: 0.18, breath: 0.12 },
	formants: [
		{
			hz: [
				[0, 420],
				[FIRST.voice, 420],
				[75, 800],
				[FIRST.cut, 700],
				[SECOND.burst, 420],
				[SECOND.voice, 420],
				[280, 800],
				[360, 780],
				[SECOND.to, 450],
			],
			width: 140,
			level: [[0, 0.7]],
		},
		{
			hz: [
				[0, 1800],
				[FIRST.voice, 1750],
				[85, 1350],
				[FIRST.cut, 1500],
				[SECOND.burst, 1800],
				[SECOND.voice, 1750],
				[290, 1330],
				[350, 1260],
				[SECOND.to, 1700],
			],
			width: 160,
			level: [[0, 1.6]],
		},
		{
			hz: [
				[0, 2600],
				[85, 2500],
				[FIRST.cut, 2600],
				[290, 2500],
				[SECOND.to, 2600],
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
				[FIRST.burst - 1, 0],
				[FIRST.burst, 1.2 * NOISE],
				[FIRST.burst + 6, 0.2 * NOISE],
				[FIRST.burst + 12, 0],
				[SECOND.burst - 1, 0],
				[SECOND.burst, 1.3 * NOISE],
				[SECOND.burst + 6, 0.2 * NOISE],
				[SECOND.burst + 12, 0],
			],
		},
		{
			hz: [[0, 3000]],
			width: 2000,
			level: [
				[0, 0],
				[FIRST.burst + 3, 0],
				[FIRST.burst + 10, 0.6 * NOISE],
				[FIRST.voice, 0.4 * NOISE],
				[FIRST.hush, 0],
				[SECOND.burst + 2, 0],
				[SECOND.burst + 9, 0.6 * NOISE],
				[SECOND.voice, 0.4 * NOISE],
				[SECOND.hush, 0],
			],
		},
		{
			hz: [[0, 3900]],
			width: 3500,
			level: [
				[0, 0],
				[SH.from, 0],
				[SH.from + 30, SH_LEVEL],
				[SH.to - 40, SH_LEVEL * 0.85],
				[SH.to, 0],
			],
		},
	],
	seed: 1985,
}

const JOSH_PANIC_CHIP = voice_chip(JOSH_PANIC, 460)

const run_board_sound_codec_cue_josh_panic = { JOSH_PANIC, JOSH_PANIC_CHIP }

export { run_board_sound_codec_cue_josh_panic }
