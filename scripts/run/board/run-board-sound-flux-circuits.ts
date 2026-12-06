import { run_board_sound_dtmf } from './run-board-sound-dtmf'
import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import type { Knot } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'
import { run_board_sound_wav } from './run-board-sound-wav'

// The time circuits' sounds, each rebuilt from the values measured on a clip (scratch `feat.mjs` /
// `fit.ts`: bands, loudness knots, partials, the clip's own peak per part): switching on, the diode
// beep, switching off, and the date confirmed and set. Computed, never recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { body_of, tones_of, at_peak } = run_board_sound_flux_body
const { rest, sound_samples } = run_board_sound_voice
const WHINE_HZ = 5640
const LOW_TONE_HZ = 612

// A tone at a held `hz` whose amplitude follows `levels`.
function tone_at(hz: number, levels: ReadonlyArray<Knot>): Segment {
	return tones_of([[0, hz]], [{ ratio: 1, levels }])
}

// A short chirp: a tone falling from `from_hz` to `to_hz` over its `ms`, held at `level`.
interface Chirp {
	from_hz: number
	to_hz: number
	level: number
	ms: number
}

const CHIRP_EDGE_MS = 10

function chirp({ from_hz, to_hz, level, ms }: Chirp): Segment {
	const held = ms - CHIRP_EDGE_MS

	return tones_of(
		[
			[0, from_hz],
			[held, to_hz],
		],
		[
			{
				ratio: 1,
				levels: [
					[0, 0],
					[CHIRP_EDGE_MS, level],
					[held, level],
					[ms, 0],
				],
			},
		],
	)
}

// Switching on: ljlqltAzzKE 7.77-8.70 s, the film's own Twin Pines scene (FWG3Dfss3Jc 218 s; the two
// match, envelope r 0.92), cleaner than the compilation's (ejleQd-l8Qg 7.7 s, the same hit with a beep
// laid under it). A crackle in 500-4000 Hz: a hit, a dip, a second swell, sinking to its end. As
// measured; nothing changed.
const SWITCH_ON_PART: BodyPart = {
	spectrum: [
		[500, 1500, 0],
		[1500, 4000, -9],
	],
	knots: [
		[0, 0],
		[50, 0.1],
		[70, 0.73],
		[90, 0.92],
		[130, 0.36],
		[150, 0.23],
		[210, 0.3],
		[290, 0.96],
		[370, 0.72],
		[470, 0.62],
		[750, 0.4],
		[790, 0.17],
		[870, 0.07],
		[930, 0],
	],
	seed: 7,
	peak: 0.524,
}

function switch_on(peak: number): Sound {
	return { peak, layers: [[body_of(SWITCH_ON_PART)]] }
}

// The diode beep: ejleQd-l8Qg 9.22-15.26 s (zZoBTajfBuE 81.1 s reads the same partials): a 600 Hz
// sine, its third and fifth harmonics 40 and 42 dB under it, on for half of each beat, the first beat
// a little after the switch-on's hit (the constants below). As measured; nothing changed.
const BEEP_MS = 500
const BEEP_EVERY_MS = 1000
const BEEP_AFTER_SWITCH_MS = 480
const BEEP_PEAK = 0.09

function beep_levels(level: number): Array<Knot> {
	return [
		[0, 0],
		[10, level],
		[BEEP_MS - 10, level],
		[BEEP_MS, 0],
	]
}

const DIODE_BEEP: Segment = tones_of(
	[[0, 600]],
	[
		{ ratio: 1, levels: beep_levels(BEEP_PEAK) },
		{ ratio: 3, levels: beep_levels(BEEP_PEAK * 0.01) },
		{ ratio: 5, levels: beep_levels(BEEP_PEAK * 0.008) },
	],
)

function diode_beep(peak: number): Sound {
	return { peak, layers: [[DIODE_BEEP]] }
}

// The beep at its own rhythm for `ms` from the start: when each beat that ends within it starts, at
// least one.
function beep_starts(ms: number): Array<number> {
	const beats = Math.max(1, Math.floor((ms - BEEP_MS) / BEEP_EVERY_MS) + 1)

	return Array.from({ length: beats }, (_, beat) => beat * BEEP_EVERY_MS)
}

// Those beats as one bed.
function diode_beeps(ms: number): Samples {
	const gap = rest(BEEP_EVERY_MS - BEEP_MS)
	const layer = beep_starts(ms).flatMap(() => [DIODE_BEEP, gap])

	return sound_samples({ peak: BEEP_PEAK, layers: [layer.slice(0, -1)] })
}

// Switching off: ejleQd-l8Qg 15.73-16.86 s (zZoBTajfBuE 96.1 s reads the same partials): a click, a
// 612 Hz tone, a 5640 Hz whine over it and on, and a crackle as the whine ends. As measured.
const OFF_CLICK: BodyPart = {
	spectrum: [
		[20, 150, -17],
		[500, 1500, 0],
		[4000, 10_000, -14],
	],
	knots: [
		[0, 0],
		[5, 0.14],
		[25, 0.03],
		[35, 0.01],
		[45, 0.06],
		[55, 1],
		[65, 0.78],
		[70, 0],
	],
	seed: 15,
	peak: 0.745,
}

const OFF_CRACKLE: BodyPart = {
	spectrum: [
		[150, 500, -3],
		[500, 1500, 0],
		[1500, 4000, -1],
	],
	knots: [
		[0, 0],
		[10, 0.34],
		[50, 0.39],
		[70, 0.96],
		[130, 0.87],
		[150, 0.56],
		[210, 0.61],
		[250, 0.5],
		[290, 0.86],
		[310, 0.27],
		[340, 0],
	],
	seed: 16,
	peak: 0.956,
}

const OFF_TONE: ReadonlyArray<Knot> = [
	[0, 0],
	[60, 0],
	[80, 0.116],
	[490, 0.116],
	[520, 0.04],
	[550, 0],
]
const OFF_WHINE: ReadonlyArray<Knot> = [
	[0, 0],
	[200, 0],
	[230, 0.17],
	[400, 0.18],
	[600, 0.15],
	[670, 0.145],
	[720, 0.05],
	[770, 0.14],
	[900, 0.15],
	[920, 0],
]
const OFF_CRACKLE_AT_MS = 790
const OFF_CHIRP_AT_MS = [850, 930] as const

// The two falling chirps on the crackle, as the confirm's set has them.
function switch_off(peak: number): Sound {
	return {
		peak,
		layers: [
			[body_of(OFF_CLICK)],
			[tone_at(LOW_TONE_HZ, OFF_TONE)],
			[tone_at(WHINE_HZ, OFF_WHINE)],
			[rest(OFF_CRACKLE_AT_MS), body_of(OFF_CRACKLE)],
			[rest(OFF_CHIRP_AT_MS[0]), chirp({ from_hz: 657, to_hz: 493, level: 0.28, ms: 70 })],
			[rest(OFF_CHIRP_AT_MS[1]), chirp({ from_hz: 470, to_hz: 410, level: 0.1, ms: 70 })],
		],
	}
}

// The date confirmed, then set: ljlqltAzzKE 22.03-22.76 s, the film's own (Doc keys in the date; the
// display shows it at 22.5 s), the user's "pii-kyu-kyu": confirmed, a click on the start of a 5640 Hz
// whine ("pii") with a 612 Hz tone under it; set, a crackle half a second after the click with two
// falling chirps on its bursts ("kyu, kyu") as the whine ends. The same parts as the compilations'
// "off". As measured, uncut; the pause before it is the old typed end's (`run-board-sound-enter.ts`
// GAP_MS).
const CONFIRM_CLICK: BodyPart = {
	spectrum: [
		[20, 150, -30],
		[150, 500, -34],
		[1500, 4000, -1],
		[4000, 10_000, 0],
	],
	knots: [
		[0, 0],
		[5, 0.04],
		[45, 0.06],
		[55, 1],
		[65, 0.39],
		[70, 0],
	],
	seed: 22,
	peak: 0.384,
}

const CONFIRM_SET: BodyPart = {
	spectrum: [
		[150, 500, -4],
		[500, 1500, -12],
		[1500, 4000, 0],
	],
	knots: [
		[0, 0],
		[10, 0.28],
		[30, 0.16],
		[50, 0.81],
		[90, 0.53],
		[110, 1],
		[150, 0.53],
		[210, 0.85],
		[230, 0],
	],
	seed: 23,
	peak: 0.083,
}

const CONFIRM_GAP_MS = 120
// The typed end sounds in the OPENING, at its level: at the ROW's level and below, the set sat far
// under the typing's presses, where the clip has its click over them.
const CONFIRM_PEAK = 0.2
const CONFIRM_SET_AT_MS = 500

// The confirm's "pii": the whine held from the click to the second chirp, rising a little at its end;
// the low tone under it to the set.
const CONFIRM_WHINE: Segment = tones_of(
	[
		[0, 5640],
		[490, 5620],
		[610, 5665],
		[650, 5690],
		[690, 5680],
	],
	[
		{
			ratio: 1,
			// Under the click as far as on the clip (it sat further under before).
			levels: [
				[0, 0],
				[10, 0.0142],
				[670, 0.0142],
				[690, 0],
			],
		},
	],
)
const CONFIRM_LOW: ReadonlyArray<Knot> = [
	[0, 0],
	[10, 0.0022],
	[490, 0.0022],
	[500, 0],
]

// The set's "kyu, kyu": two short falling chirps on the set's two crackle bursts.
const CHIRP_AT_MS = [530, 630] as const

// The whole set after the pause, at `peak`: the typed end, and a PROGRESS's end.
function confirm_set(peak: number): Sound {
	const gap = rest(CONFIRM_GAP_MS)

	return {
		peak,
		layers: [
			[gap, body_of(CONFIRM_CLICK)],
			[gap, CONFIRM_WHINE],
			[gap, tone_at(LOW_TONE_HZ, CONFIRM_LOW)],
			[gap, rest(CONFIRM_SET_AT_MS), body_of(CONFIRM_SET)],
			[gap, rest(CHIRP_AT_MS[0]), chirp({ from_hz: 570, to_hz: 430, level: 0.009, ms: 50 })],
			[gap, rest(CHIRP_AT_MS[1]), chirp({ from_hz: 650, to_hz: 410, level: 0.01, ms: 50 })],
		],
	}
}

function confirm_samples(): Samples {
	return at_peak(sound_samples(confirm_set(CONFIRM_PEAK)), CONFIRM_PEAK)
}

// The typed-end WAV's path; `undefined` when it cannot be written.
function confirm_wav(directory?: string): string | undefined {
	return run_board_sound_wav.resolved_samples(
		{
			name: 'flux-confirm',
			key: '',
			sample_rate: run_board_sound_shape.SAMPLE_RATE,
			render: () => run_board_sound_dtmf.pcm(confirm_samples()),
		},
		directory,
	)
}

const run_board_sound_flux_circuits = {
	BEEP_AFTER_SWITCH_MS,
	BEEP_EVERY_MS,
	SWITCH_ON_PART,
	beep_starts,
	confirm_samples,
	confirm_set,
	confirm_wav,
	diode_beep,
	diode_beeps,
	switch_off,
	switch_on,
}

export { run_board_sound_flux_circuits }
