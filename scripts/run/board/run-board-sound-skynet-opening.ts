import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Tone } from './run-board-sound-shape'
import { run_board_sound_skynet_film, type Stretch } from './run-board-sound-skynet-film'
import { run_board_sound_skynet_hud } from './run-board-sound-skynet-hud'
import { run_board_sound_trace, type Knot, type Partial } from './run-board-sound-trace'
import type { Segment, Sound } from './run-board-sound-voice'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import { run_board_theme_skynet_blocks } from './run-board-theme-skynet-blocks'

// OPENING — T2's reboot, the vision switching on, the whole sequence from the cut (video D8kezWRetKA
// from 7.00 s, measured full-band; https://youtu.be/D8kezWRetKA?t=7), each sound at the film's own
// offset from the cut, which the drawn part follows action by action
// (`run-board-theme-skynet-opening.ts`: its time 0 is the film's 7.00 s). What the scene plays: noise
// bursts on the static and glitch frames; the vision's steady tone once the red vision is on; rising
// chirps as REROUTE types; a ~718 Hz tone from then on, with a short gap; nine beeps as ALTERNATE
// POWER completes and holds, the ~718 Hz tone under them to the cut. No letter ticks: the film plays
// none while the words type. The scene's score and rumble under 400 Hz is not built.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { TICK_MS } = run_board_theme_host_state
const { FIRST_BURST, HELD_MS, LETTER, reboot_burst } = run_board_sound_skynet_film
const { letter_moments } = run_board_theme_skynet_blocks
const { vision_cues } = run_board_sound_skynet_hud
const { family } = run_board_sound_trace
const { tone } = run_board_sound_shape
const BURST_SEED = 9001
const SEEDS_EACH = 10

// ALTERNATE POWER whole and the cut, on the film's own times, which both versions of the opening keep
// (`run-board-theme-skynet-opening.ts` → `BOOT.cut`, `run-board-theme-skynet-reroute-times.ts`).
const DONE_MS = 3400
const CUT_MS = 110 * TICK_MS

// A tone at `level` of its sound's loudest part.
function toned(level: number, spec: Tone): Segment {
	return { samples: () => tone(spec).map((value) => value * level) }
}

// The six bursts in the reboot's band (`REBOOT_BAND`), each as read on d8-on.wav at 10 ms steps in
// its 3-9 kHz band: onset, stretches (length, level, decay) and loudness beside the loudest (the
// fifth). The band alone: no burst has a low part that starts and ends with it — the ~275 Hz line
// that rises with the fourth runs on ~0.5 s past it, the scene's score, not built.
const BURSTS: ReadonlyArray<{ at_ms: number; level: number; stretches: ReadonlyArray<Stretch> }> = [
	// As the picture comes on (shared with the NOTICE's call).
	{ at_ms: 0, level: 0.84, stretches: FIRST_BURST },
	// Over the glitch frames: three pieces with two dips between.
	{
		at_ms: 535,
		level: 0.75,
		stretches: [
			[245, 1, 700],
			[55, 0.2, HELD_MS],
			[120, 0.75, HELD_MS],
			[45, 0.15, HELD_MS],
			[50, 0.4, 40],
		],
	},
	// A short lead, a dip, the burst and its fall.
	{
		at_ms: 1265,
		level: 0.5,
		stretches: [
			[40, 0.6, HELD_MS],
			[10, 0.2, HELD_MS],
			[165, 1, 800],
			[70, 0.5, 50],
		],
	},
	{
		at_ms: 1635,
		level: 0.95,
		stretches: [
			[175, 1, 500],
			[70, 0.25, 60],
		],
	},
	// As REROUTE's square stands after the word: on and off at once, a faint tail.
	{
		at_ms: 2655,
		level: 1,
		stretches: [
			[83, 1, HELD_MS],
			[50, 0.15, 30],
		],
	},
	// As ALTERNATE POWER types: a quick top dying away.
	{
		at_ms: 3160,
		level: 0.5,
		stretches: [
			[35, 1, HELD_MS],
			[140, 0.8, 45],
		],
	},
]
const BURST_PEAK = 0.07

function bursts(): Array<Cue> {
	return BURSTS.map(({ at_ms, level, stretches }, index) => ({
		at_ms,
		sound: reboot_burst(stretches, BURST_SEED + index * SEEDS_EACH, BURST_PEAK * level),
	}))
}

// The chirps as REROUTE types: two rising lines about a fourth-and-a-bit apart, and a third line
// above them at the start; pitch track of the lower line, ms from the chirps' start.
const CHIRP_AT_MS = 1980
const CHIRP_PITCH: ReadonlyArray<Knot> = [
	[0, 1440],
	[80, 1460],
	[140, 1500],
	[200, 1575],
	[260, 1555],
	[300, 1624],
	[340, 1730],
	[400, 1791],
	[440, 1805],
	[470, 1895],
]
const CHIRP_LINES: ReadonlyArray<Partial> = [
	{
		ratio: 1,
		levels: [
			[0, 0],
			[60, 0.6],
			[440, 0.6],
			[490, 0],
		],
	},
	{
		ratio: 1.45,
		levels: [
			[0, 0],
			[10, 0.7],
			[200, 0.6],
			[290, 1],
			[340, 0.8],
			[460, 0.4],
			[490, 0],
		],
	},
	{
		ratio: 2.15,
		levels: [
			[0, 0],
			[10, 0.6],
			[140, 0.6],
			[160, 0],
		],
	},
]
// The scene's levels, read on d8-on.wav as each part's RMS in its own band (4096-point frames) and
// matched on the board's render read the same way, the bursts at the OPENING's level: beside the
// first burst's top the beeps sit ~5 dB above, the ~718 Hz tone ~13 dB, the chirps ~16 dB and the
// vision's tone ~35 dB under — the beeps' peaks under the bursts' (a noise peaks far above its RMS).
const CHIRPS: Sound = {
	peak: 0.0062,
	layers: [[{ samples: () => family(CHIRP_PITCH, CHIRP_LINES) }]],
}

// The ~718 Hz tone: on as REROUTE types, a short gap, then on to the cut under the beeps.
const LOW_PEAK = 0.0047

function low_tone(): Array<Cue> {
	const second_ms = 2750

	return [
		{
			at_ms: 2250,
			sound: { peak: LOW_PEAK, layers: [[toned(1, { hz: 718, ms: 200, wave: 'sine' })]] },
		},
		{
			at_ms: second_ms,
			sound: {
				peak: LOW_PEAK,
				layers: [[toned(1, { hz: 718, ms: CUT_MS - second_ms, wave: 'sine' })]],
			},
		},
	]
}

// The nine beeps, `BEEP_AFTER_MS` after ALTERNATE POWER is whole as in the film, each on for its
// measured length at its measured period, with its 2nd and 3rd partials at their read levels.
const BEEP_AFTER_MS = 51
const BEEP_EVERY_MS = 227.5
const BEEP_COUNT = 9
const BEEP: Sound = {
	peak: 0.0355,
	layers: [
		[toned(1, { hz: 1878, ms: 113, wave: 'sine' })],
		[toned(0.045, { hz: 3756, ms: 113, wave: 'sine' })],
		[toned(0.015, { hz: 5634, ms: 113, wave: 'sine' })],
	],
}

function beeps(): Array<Cue> {
	return Array.from({ length: BEEP_COUNT }, (_, index) => ({
		at_ms: DONE_MS + BEEP_AFTER_MS + BEEP_EVERY_MS * index,
		sound: BEEP,
	}))
}

// The vision's tone from the red vision coming on (`run-board-theme-skynet-opening.ts`: at 0.3 s) to
// the cut, at the scene's own faint level (`CHIRPS`).
const VISION_ON_MS = 300
const VISION_PEAK = 0.0005

// The side blocks' typing (`run-board-theme-skynet-blocks.ts`), the user's direction: the reboot
// scene plays no tick, so each letter takes the film HUD's own tick from another scene (`LETTER`, T2's
// bar scene, XPtVZ69lomk 68.8 s; theme-sound.md → "Where a film sound plays", B), at its level there
// beside the vision's tone — the tone ~12 dB under the tick (`run-board-sound-skynet-hud.ts`) — over
// this scene's vision tone.
const TICK: Sound = { peak: VISION_PEAK * 2.8, layers: LETTER.layers }

function block_ticks(): Array<Cue> {
	return letter_moments().map((at_ms) => ({ at_ms, sound: TICK }))
}

// The opening's sound, the same for both versions of the reboot: they share the film's timeline.
const OPENING_CUES: ReadonlyArray<Cue> = [
	...block_ticks(),
	...bursts(),
	...vision_cues(CUT_MS, VISION_ON_MS, VISION_PEAK),
	{ at_ms: CHIRP_AT_MS, sound: CHIRPS },
	...low_tone(),
	...beeps(),
]

const run_board_sound_skynet_opening = { OPENING_CUES }

export { run_board_sound_skynet_opening }
