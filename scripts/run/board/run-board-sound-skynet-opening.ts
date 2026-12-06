import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Tone } from './run-board-sound-shape'
import { run_board_sound_skynet_film } from './run-board-sound-skynet-film'
import { run_board_sound_skynet_hud } from './run-board-sound-skynet-hud'
import { run_board_sound_trace, type Knot, type Partial } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import { run_board_theme_skynet_reroute } from './run-board-theme-skynet-reroute'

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
const { REROUTE_TIMES } = run_board_theme_skynet_reroute
const { family } = run_board_sound_trace
const { band_hiss } = run_board_sound_voice
const { tone } = run_board_sound_shape

// The moments a drawn part puts the film's later sounds on: how much later than the film its
// REROUTE hold runs (from REROUTE complete on), ALTERNATE POWER whole, the cut.
interface OpeningTimes {
	shift_ms: number
	done_ms: number
	cut_ms: number
}

// The first reboot (`run-board-theme-skynet-opening.ts`) on the film's own times: ALTERNATE POWER
// whole at 3.40 s, the cut (`BOOT.cut`) at 5.50 s.
const FILM_TIMES: OpeningTimes = { shift_ms: 0, done_ms: 3400, cut_ms: 110 * TICK_MS }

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
// REROUTE's square flickers and as ALTERNATE POWER types — those two after REROUTE is complete, so
// as much later as the part's hold runs.
function bursts(times: OpeningTimes): Array<Cue> {
	return [
		{ at_ms: 0, sound: burst(200, 100, 9001) },
		{ at_ms: 550, sound: burst(490, HELD_MS, 9002) },
		{ at_ms: 1300, sound: burst(200, 100, 9010) },
		{ at_ms: 1650, sound: burst(250, HELD_MS, 9011) },
		{ at_ms: 2650 + times.shift_ms, sound: burst(70, 40, 9013) },
		{ at_ms: 3150 + times.shift_ms, sound: burst(100, 50, 9014) },
	]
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
// Raised from the film's level, ~28 dB under the beeps there, so the chirps are heard on the board.
const CHIRPS: Sound = {
	peak: 0.02,
	layers: [[{ samples: () => family(CHIRP_PITCH, CHIRP_LINES) }]],
}

// The ~718 Hz tone: on as REROUTE types, a short gap, then on to the cut under the beeps; ~16 dB
// under the beeps as read. Its second stretch starts as much later as the part's hold runs and, a
// steady tone, carries the part's longer typing to the cut.
const LOW_PEAK = 0.015

function low_tone(times: OpeningTimes): Array<Cue> {
	const second_ms = 2750 + times.shift_ms

	return [
		{
			at_ms: 2250,
			sound: { peak: LOW_PEAK, layers: [[toned(1, { hz: 718, ms: 200, wave: 'sine' })]] },
		},
		{
			at_ms: second_ms,
			sound: {
				peak: LOW_PEAK,
				layers: [[toned(1, { hz: 718, ms: times.cut_ms - second_ms, wave: 'sine' })]],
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
	peak: 0.1,
	layers: [
		[toned(1, { hz: 1878, ms: 113, wave: 'sine' })],
		[toned(0.045, { hz: 3756, ms: 113, wave: 'sine' })],
		[toned(0.015, { hz: 5634, ms: 113, wave: 'sine' })],
	],
}

function beeps(times: OpeningTimes): Array<Cue> {
	return Array.from({ length: BEEP_COUNT }, (_, index) => ({
		at_ms: times.done_ms + BEEP_AFTER_MS + BEEP_EVERY_MS * index,
		sound: BEEP,
	}))
}

// The vision's tone from the red vision coming on (`run-board-theme-skynet-opening.ts`: at 0.3 s) to
// the cut; a steady tone, it carries the part's longer hold.
const VISION_ON_MS = 300

function opening_cues(times: OpeningTimes): ReadonlyArray<Cue> {
	return [
		...bursts(times),
		...vision_cues(times.cut_ms, VISION_ON_MS),
		{ at_ms: CHIRP_AT_MS, sound: CHIRPS },
		...low_tone(times),
		...beeps(times),
	]
}

// The opening's sound: on the reboot with the circuit panel (`run-board-theme-skynet-reroute.ts`),
// and on the first reboot, kept for it.
const OPENING_CUES = opening_cues(REROUTE_TIMES)
const REBOOT_CUES = opening_cues(FILM_TIMES)

const run_board_sound_skynet_opening = { OPENING_CUES, REBOOT_CUES }

export { run_board_sound_skynet_opening }
