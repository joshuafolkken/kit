import { run_board_sound_dtmf } from './run-board-sound-dtmf'
import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import { run_board_sound_flux_kyu, type KyuSet } from './run-board-sound-flux-kyu'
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
const { kyu_layers } = run_board_sound_flux_kyu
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
	[230, 0.12],
	[400, 0.127],
	[600, 0.106],
	[670, 0.102],
	[720, 0.035],
	[770, 0.1],
	[900, 0.106],
	[920, 0],
]
// The "kyu, kyu" as the whine ends: a loud falling chirp on odd partials, then the two units
// (`run-board-sound-flux-kyu.ts`), as this clean copy has them; what was read as a crackle here. The
// whine, the chirp and the units at its weighted balance against the click.
const OFF_KYU: KyuSet = {
	lead_at_ms: 850,
	lead: {
		from_hz: 700,
		to_hz: 430,
		ms: 80,
		partials: [
			[1, 0.245],
			[3, 0.025],
			[5, 0.07],
			[7, 0.084],
		],
	},
	units_at_ms: [930, 1020],
	scale: 0.9,
}

function switch_off(peak: number): Sound {
	return {
		peak,
		layers: [
			[body_of(OFF_CLICK)],
			[tone_at(LOW_TONE_HZ, OFF_TONE)],
			[tone_at(WHINE_HZ, OFF_WHINE)],
			...kyu_layers(OFF_KYU),
		],
	}
}

// The date confirmed, then set: ljlqltAzzKE 22.03-22.76 s, the film's own (Doc keys in the date; the
// display shows it at 22.5 s), the user's "pii-kyu-kyu": confirmed, a click on the start of a 5640 Hz
// whine ("pii") with a 612 Hz tone under it; set, a short falling chirp and two "kyu" units
// (`run-board-sound-flux-kyu.ts`) as the whine ends. The same parts as the compilations' "off". As
// measured, uncut; the pause before it is the old typed end's (`run-board-sound-enter.ts` GAP_MS).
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

const CONFIRM_GAP_MS = 120
// The typed end sounds in the OPENING, at its level: at the ROW's level and below, the set sat far
// under the typing's presses, where the clip has its click over them.
const CONFIRM_PEAK = 0.2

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
			// Under the click as far as on the clean copy (the film clip has it further under).
			levels: [
				[0, 0],
				[10, 0.058],
				[670, 0.058],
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

// The set's "kyu, kyu": a short falling chirp, then the two units, at the clean copy's balance against
// the click (the switch-off's; on the film clip they sit under its noise, far lower against the click).
const CONFIRM_KYU_SCALE = 0.48
const CONFIRM_KYU: KyuSet = {
	lead_at_ms: 540,
	lead: { from_hz: 560, to_hz: 470, ms: 25, partials: [[1, 0.15 * CONFIRM_KYU_SCALE]] },
	units_at_ms: [565, 660],
	scale: CONFIRM_KYU_SCALE,
}

// The whole set after the pause, at `peak`: the typed end, and a PROGRESS's end.
function confirm_set(peak: number): Sound {
	const gap = rest(CONFIRM_GAP_MS)

	return {
		peak,
		layers: [
			[gap, body_of(CONFIRM_CLICK)],
			[gap, CONFIRM_WHINE],
			[gap, tone_at(LOW_TONE_HZ, CONFIRM_LOW)],
			...kyu_layers(CONFIRM_KYU).map((layer) => [gap, ...layer]),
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
