import { run_board_theme_skynet_ending_times } from '#scripts/run/board/theme/skynet/run-board-theme-skynet-ending-times'
import type { Band } from './run-board-sound-filter'
import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_skynet_ending } from './run-board-sound-skynet-ending'
import { run_board_sound_skynet_film, type Stretch } from './run-board-sound-skynet-film'
import { run_board_sound_trace, type Partial } from './run-board-sound-trace'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// The ENDING's sounds on the film's own instants within the shot (`SOUND_AT`,
// `run-board-theme-skynet-ending-times.ts`; https://youtu.be/cmmbBo8RYoE?t=160), read on the same
// upload's track (cmmbBo8RYoE from 160.00 s, its picture's red shot from 160.285 s on that clock):
// the typing ticks and the steady tone from the shot's first frame, the ticks to the collapse and the
// tone to the line; four noise bursts in the roll and on the bars and the hatch; the Λ from the
// collapse, its top mid-squeeze; the click, its swirl and the three sweeps with the line at half its
// length. Each sound at its own length, nothing stretched or cut. Levels: the scene's own balance —
// each element's band RMS on the track beside the loudest (the first sweep), set on the board's
// render read the same way, the first sweep at the ENDING's level. Unchecked by ear.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { HELD_MS, LETTER, LETTER_MS, reboot_burst } = run_board_sound_skynet_film
const { LAMBDA, SHUTDOWN } = run_board_sound_skynet_ending
const { SHOT, SOUND_AT } = run_board_theme_skynet_ending_times
const { family } = run_board_sound_trace
const { sample_at, sound_samples } = run_board_sound_voice
const { silence } = run_board_sound_shape

// The bursts' band as read in five bands on the track: even from ~3.75 to ~11 kHz with its middle
// highest (~6-9 kHz, the strongest bins 7.6-8.9 kHz), ~8 dB down at 2.6-3.75 kHz, ~12 dB down at
// 11-16 kHz; nothing under 1.2 kHz rises with them — no thump. Filled: a one-pole-edged band peaked
// at 7.5 kHz.
const BURST_BAND: Band = { low_hz: 3000, high_hz: 11_000, peak: { hz: 7500, q: 1 } }
const BURST_SEED = 9101
const SEEDS_EACH = 10

// The four bursts, each read on its envelope: stretches (length, level, decay) and loudness beside the
// loudest (the first, short and as loud in RMS as the third's long top).
const BURSTS: ReadonlyArray<{ level: number; stretches: ReadonlyArray<Stretch> }> = [
	// A short top in the roll.
	{
		level: 1,
		stretches: [
			[20, 0.7, HELD_MS],
			[35, 1, HELD_MS],
			[30, 0.5, 40],
		],
	},
	// A held top, a step down and its fall, on the roll's black bars.
	{
		level: 0.55,
		stretches: [
			[75, 1, HELD_MS],
			[25, 0.8, HELD_MS],
			[40, 0.35, 40],
		],
	},
	// Held through the bars and the hatch, one dip.
	{
		level: 0.91,
		stretches: [
			[110, 1, HELD_MS],
			[25, 0.5, HELD_MS],
			[115, 0.95, HELD_MS],
			[25, 0.4, 30],
		],
	},
	// On the last hatch frames: a top, a gap, a shorter piece, a gap, a blip.
	{
		level: 0.73,
		stretches: [
			[85, 1, HELD_MS],
			[25, 0, HELD_MS],
			[40, 0.8, 40],
			[40, 0, HELD_MS],
			[25, 0.55, HELD_MS],
		],
	},
]

// The typing ticks from the shot's start to the collapse, the HUD's own tick (`LETTER`), at the
// train's period read by the autocorrelation of its tick-band envelope over the whole train (its
// bursts make single onsets unreliable; the clean stretches agree within a step).
const TICK_EVERY_MS = 55.5
const TICKS = Math.ceil(SHOT.collapse / TICK_EVERY_MS)
// The steady tone at its read pitch (strongest bins 3.96-4.0 kHz), on to the line, out over `STEADY_OFF_MS`.
const STEADY_HZ = 3990
const STEADY_OFF_MS = 50
const STEADY_MS = SHOT.line + STEADY_OFF_MS

// The levels, from the balance read on the track (`run-board-sound-skynet-ending-cues.ts` header).
const PEAKS = {
	ticks: 0.0261,
	steady: 0.003,
	burst: 0.1,
	lambda: 0.0251,
	shutdown: 0.1,
}

// The whole tick, all its partials together, laid at each tick's start: a layer shorter than the tick
// must not move the next one.
function ticking(): Samples {
	const one = sound_samples(LETTER)
	const out = silence(TICKS * TICK_EVERY_MS + LETTER_MS)

	for (let index = 0; index < TICKS; index += 1) {
		out.set(
			one.subarray(0, out.length - sample_at(index * TICK_EVERY_MS)),
			sample_at(index * TICK_EVERY_MS),
		)
	}

	return out
}

const TICKING: Sound = {
	peak: PEAKS.ticks,
	layers: [[{ samples: ticking }]],
}

const STEADY_LINE: Partial = {
	ratio: 1,
	levels: [
		[0, 0],
		[20, 1],
		[STEADY_MS - STEADY_OFF_MS, 1],
		[STEADY_MS, 0],
	],
}
const STEADY: Sound = {
	peak: PEAKS.steady,
	layers: [[{ samples: () => family([[0, STEADY_HZ]], [STEADY_LINE]) }]],
}

function bursts(): Array<Cue> {
	return BURSTS.map(({ level, stretches }, index) => ({
		at_ms: SOUND_AT.bursts[index] ?? 0,
		sound: reboot_burst(
			stretches,
			BURST_SEED + index * SEEDS_EACH,
			PEAKS.burst * level,
			BURST_BAND,
		),
	}))
}

const ENDING_CUES: ReadonlyArray<Cue> = [
	{ at_ms: 0, sound: TICKING },
	{ at_ms: 0, sound: STEADY },
	...bursts(),
	{ at_ms: SOUND_AT.lambda, sound: { ...LAMBDA, peak: PEAKS.lambda } },
	{ at_ms: SOUND_AT.click, sound: { ...SHUTDOWN, peak: PEAKS.shutdown } },
]

const run_board_sound_skynet_ending_cues = { ENDING_CUES }

export { run_board_sound_skynet_ending_cues }
