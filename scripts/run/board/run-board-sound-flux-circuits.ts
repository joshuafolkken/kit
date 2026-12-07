import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import { run_board_sound_flux_kyu, type KyuSet } from './run-board-sound-flux-kyu'
import { run_board_sound_flux_switch_on } from './run-board-sound-flux-switch-on'
import type { Samples } from './run-board-sound-shape'
import type { Knot } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'

// The time circuits' sounds, each rebuilt from the values measured on a clip (scratch `feat.mjs` /
// `fit.ts`: bands, loudness knots, partials, the clip's own peak per part): switching on, the diode
// beep, switching off, and the date confirmed and set. Computed, never recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { body_of, tones_of, at_peak } = run_board_sound_flux_body
const { rest, sound_samples } = run_board_sound_voice
const { kyu_layers } = run_board_sound_flux_kyu
const { SWITCH_ON_MS, switch_on_layers } = run_board_sound_flux_switch_on
const WHINE_HZ = 5640
const LOW_TONE_HZ = 612

// A tone at a held `hz` whose amplitude follows `levels`.
function tone_at(hz: number, levels: ReadonlyArray<Knot>): Segment {
	return tones_of([[0, hz]], [{ ratio: 1, levels }])
}

// Switching on: `run-board-sound-flux-switch-on.ts`.
function switch_on(peak: number): Sound {
	return { peak, layers: switch_on_layers() }
}

// The diode beep: ejleQd-l8Qg 9.22-15.26 s (zZoBTajfBuE 81.1 s reads the same partials): a 600 Hz
// sine, its third and fifth harmonics 40 and 42 dB under it, on for half of each beat, its edges
// ramped as slowly as the clip's (scratch `beep.mjs`). As measured; nothing changed.
const BEEP_MS = 500
const BEEP_EVERY_MS = 1000
const BEEP_PEAK = 0.09
const BEEP_RAMP_MS = 27

function beep_levels(level: number): Array<Knot> {
	return [
		[0, 0],
		[BEEP_RAMP_MS, level],
		[BEEP_MS - BEEP_RAMP_MS, level],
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

// A ROW's beep bed `ms` long: the switch-on sounds alone, then the beep at its own rhythm, each beat
// that ends within the row's typing (the user's order, 2026-12-07); none on a row too short for one.
function diode_beeps(ms: number): Samples {
	const beats = Math.max(0, Math.floor((ms - SWITCH_ON_MS - BEEP_MS) / BEEP_EVERY_MS) + 1)
	const gap = rest(BEEP_EVERY_MS - BEEP_MS)
	const layer = Array.from({ length: beats }, () => [gap, DIODE_BEEP]).flat()

	return sound_samples({
		peak: BEEP_PEAK,
		layers: [[rest(SWITCH_ON_MS - BEEP_EVERY_MS + BEEP_MS), ...layer]],
	})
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
// The hiss the whine carries (ejleQd-l8Qg 16.00-16.55 s): noise over 1.5 kHz, most of it near the
// whine, a little low under it, starting and ending with the whine and following it, 20 dB and more
// over the copy's floor; before the whine the copy has next to none. Its loudness against the tones
// is the copy's.
const WHINE_TOP = 0.127
const OFF_HISS: BodyPart = {
	spectrum: [
		[150, 500, -9],
		[1500, 4000, -10],
		[4000, 6000, 0],
	],
	knots: OFF_WHINE.map(([at, level]) => [at, level / WHINE_TOP] as const),
	seed: 16,
	peak: 0.036,
}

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
			[body_of(OFF_HISS)],
			...kyu_layers(OFF_KYU),
		],
	}
}

// The date confirmed, then set: ljlqltAzzKE 22.03-22.76 s, the film's own (Doc keys in the date; the
// display shows it at 22.5 s), the user's "pii-kyu-kyu": confirmed, a click on the start of a 5640 Hz
// whine ("pii") with a 612 Hz tone under it; set, a short falling chirp and two "kyu" units
// (`run-board-sound-flux-kyu.ts`) as the whine ends. The same parts as the compilations' "off". As
// measured, uncut, after a short pause.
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
// The level its samples are made at, for their length.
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
const CONFIRM_KYU_SCALE = 0.53
const CONFIRM_KYU: KyuSet = {
	lead_at_ms: 540,
	lead: { from_hz: 560, to_hz: 470, ms: 25, partials: [[1, 0.24 * CONFIRM_KYU_SCALE]] },
	units_at_ms: [565, 660],
	scale: CONFIRM_KYU_SCALE,
}

// The whole set after the pause, at `peak`: a PROGRESS's end.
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

const run_board_sound_flux_circuits = {
	BEEP_MS,
	BEEP_RAMP_MS,
	CONFIRM_CLICK,
	CONFIRM_KYU,
	OFF_CLICK,
	OFF_HISS,
	OFF_KYU,
	OFF_WHINE,
	beep_starts,
	confirm_samples,
	confirm_set,
	diode_beep,
	diode_beeps,
	switch_off,
	switch_on,
}

export { run_board_sound_flux_circuits }
