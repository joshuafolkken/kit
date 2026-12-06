import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Tone } from './run-board-sound-shape'
import { run_board_sound_skynet_film } from './run-board-sound-skynet-film'
import { run_board_sound_skynet_hud } from './run-board-sound-skynet-hud'
import { run_board_sound_trace, type Knot, type Partial } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'
import { run_board_theme_host_state } from './run-board-theme-host-state'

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
const { HELD_MS, REBOOT_BAND } = run_board_sound_skynet_film
const { vision_cues } = run_board_sound_skynet_hud
const { family } = run_board_sound_trace
const { band_hiss } = run_board_sound_voice
const { tone } = run_board_sound_shape
// The drawn part's length (`run-board-theme-skynet-opening.ts` → `BOOT.cut`): the film's cut back.
const OPENING_MS = 110 * TICK_MS

// A tone at `level` of its sound's loudest part.
function toned(level: number, spec: Tone): Segment {
	return { samples: () => tone(spec).map((value) => value * level) }
}

// A burst in the reboot's combed band, with the thump read under the bursts (its length and decay
// filled).
function burst(ms: number, decay_ms: number, seed: number): Sound {
	return {
		peak: 0.07,
		layers: [
			[band_hiss(REBOOT_BAND, ms, decay_ms, seed)],
			[toned(0.35, { hz: 275, ms: 150, wave: 'sine', decay_ms: 80 })],
		],
	}
}

// The bursts' onsets and lengths from the cut: four as the picture glitches, two short ones as
// REROUTE's square flickers and as ALTERNATE POWER types.
const BURSTS: ReadonlyArray<Cue> = [
	{ at_ms: 0, sound: burst(200, 100, 9001) },
	{ at_ms: 550, sound: burst(490, HELD_MS, 9002) },
	{ at_ms: 1300, sound: burst(200, 100, 9010) },
	{ at_ms: 1650, sound: burst(250, HELD_MS, 9011) },
	{ at_ms: 2650, sound: burst(70, 40, 9013) },
	{ at_ms: 3150, sound: burst(100, 50, 9014) },
]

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
// Raised from the film's level, ~28 dB under the beeps there, so the chirps are heard on the board.
const CHIRPS: Sound = {
	peak: 0.02,
	layers: [[{ samples: () => family(CHIRP_PITCH, CHIRP_LINES) }]],
}

// The ~718 Hz tone: on as REROUTE types, a short gap, then on to the cut under the beeps; ~16 dB
// under the beeps as read.
const LOW_PEAK = 0.015
const LOW_TONE: ReadonlyArray<Cue> = [
	{
		at_ms: 2250,
		sound: { peak: LOW_PEAK, layers: [[toned(1, { hz: 718, ms: 200, wave: 'sine' })]] },
	},
	{
		at_ms: 2750,
		sound: {
			peak: LOW_PEAK,
			layers: [[toned(1, { hz: 718, ms: OPENING_MS - 2750, wave: 'sine' })]],
		},
	},
]

// The nine beeps from the cut's +3.45 s, each on for its measured length at its measured period, with
// its 2nd and 3rd partials at their read levels.
const BEEP_AT_MS = 3451
const BEEP_EVERY_MS = 227.5
const BEEP_COUNT = 9
const BEEP: Sound = {
	peak: 0.1,
	layers: [
		[toned(1, { hz: 1878, ms: 113, wave: 'sine' })],
		[toned(0.045, { hz: 3756, ms: 113, wave: 'sine' })],
		[toned(0.015, { hz: 5634, ms: 113, wave: 'sine' })],
	],
}
const BEEPS: ReadonlyArray<Cue> = Array.from({ length: BEEP_COUNT }, (_, index) => ({
	at_ms: BEEP_AT_MS + BEEP_EVERY_MS * index,
	sound: BEEP,
}))

// The vision's tone from the red vision coming on (`run-board-theme-skynet-opening.ts`: at 0.3 s).
const VISION_ON_MS = 300

const OPENING_CUES: ReadonlyArray<Cue> = [
	...BURSTS,
	...vision_cues(OPENING_MS, VISION_ON_MS),
	{ at_ms: CHIRP_AT_MS, sound: CHIRPS },
	...LOW_TONE,
	...BEEPS,
]

const run_board_sound_skynet_opening = { OPENING_CUES }

export { run_board_sound_skynet_opening }
