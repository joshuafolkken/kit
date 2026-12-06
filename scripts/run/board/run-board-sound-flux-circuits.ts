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
const { silence } = run_board_sound_shape
const WHINE_HZ = 5640
const LOW_TONE_HZ = 612

// A tone at a held `hz` whose amplitude follows `levels`.
function tone_at(hz: number, levels: ReadonlyArray<Knot>): Segment {
	return tones_of([[0, hz]], [{ ratio: 1, levels }])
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
	[170, 0],
	[200, 0.08],
	[370, 0.14],
	[700, 0.09],
	[850, 0.1],
	[880, 0],
]
const OFF_CRACKLE_AT_MS = 790

function switch_off(peak: number): Sound {
	return {
		peak,
		layers: [
			[body_of(OFF_CLICK)],
			[tone_at(LOW_TONE_HZ, OFF_TONE)],
			[tone_at(WHINE_HZ, OFF_WHINE)],
			[rest(OFF_CRACKLE_AT_MS), body_of(OFF_CRACKLE)],
		],
	}
}

// The date confirmed, then set: ljlqltAzzKE 22.03-22.76 s, the film's own (Doc keys in the date; the
// display shows it at 22.5 s). Confirmed: a click with a faint 5640 Hz whine and 612 Hz tone under
// it; set: a crackle half a second after the click. The same parts as the compilations' "off". As
// measured; the pause before it is the old typed end's (`run-board-sound-enter.ts` GAP_MS).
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
const CONFIRM_PEAK = 0.09
const CONFIRM_SET_AT_MS = 500

// The confirm's faint tones: held at `level` from the click's end to the set.
function confirm_tone(level: number): Array<Knot> {
	return [
		[0, 0],
		[60, 0],
		[80, level],
		[460, level],
		[480, 0],
	]
}

function confirm_samples(): Samples {
	const out = sound_samples({
		peak: CONFIRM_PEAK,
		layers: [
			[body_of(CONFIRM_CLICK)],
			[tone_at(WHINE_HZ, confirm_tone(0.0061))],
			[tone_at(LOW_TONE_HZ, confirm_tone(0.0018))],
			[rest(CONFIRM_SET_AT_MS), body_of(CONFIRM_SET)],
		],
	})

	return Float64Array.from([...silence(CONFIRM_GAP_MS), ...at_peak(out, CONFIRM_PEAK)])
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
	confirm_samples,
	confirm_wav,
	diode_beep,
	switch_off,
	switch_on,
}

export { run_board_sound_flux_circuits }
