import { run_board_sound_filter, type Band } from './run-board-sound-filter'
import { run_board_sound_flux_body, type Spectrum } from './run-board-sound-flux-body'
import { run_board_sound_flux_switch_on } from './run-board-sound-flux-switch-on'
import { run_board_sound_flux_track } from './run-board-sound-flux-track'
import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import type { Knot } from './run-board-sound-trace'

// The interior's spark sound under a ROW's diode beep, the user's "zii": zZoBTajfBuE 97.9-102.2 s
// (the effect alone, no dialogue; FWG3Dfss3Jc 233.2-234.6 / 237.6-239.7 s, the scene, reads the same
// arc), measured in scratch `spark.ts`, `arc.ts`, `loop.ts`, `cyc.ts`. An electric arc:
// a hiss whose lower half is pulsed at the mains' rate, one sharp pulse a period and a weaker one half
// a period on (the envelope repeats each period and its modulation has lines at the mains' rate and
// twice it), the two halves swelling and dipping apart along a phrase the effect repeats (its
// envelope matches itself one `PHRASE_MS` on): the colour wavers as they do. Made from seeds for the
// row's length, the phrase's levels repeated on it. Computed, never recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { body, shaped } = run_board_sound_flux_body
const { at_unit } = run_board_sound_flux_track
const { SAMPLE_RATE } = run_board_sound_shape
const { banded } = run_board_sound_filter
const { SWITCH_ON_MS } = run_board_sound_flux_switch_on
const MS_PER_SECOND = 1000
const DB_PER_DECADE = 20
const DECADE = 10
const HALF = 0.5

// The two halves of the hiss: loudness per hertz in each band against the 3-4 kHz band's
// (zZoBTajfBuE 97.6-102 s, the frames free of clicks), the lower one's arc darker than its steady
// part (its pulses deepest where the clip's colour is lowest, scratch `arc.ts`).
const LOW: Spectrum = [
	[3300, 4000, 0],
	[4000, 5000, -1],
]
const ARC: Spectrum = [[3000, 3800, 0]]
const HIGH: Spectrum = [
	[5000, 6000, -1],
	[6000, 8000, -1],
	[8000, 10_000, -24],
]
const LOW_SEED = 31
const ARC_SEED = 37
const HIGH_SEED = 43
// Each half held once more to the hiss's outer band, so its edges fall as steeply as the clip's.
const EDGES: Band = { low_hz: 2800, high_hz: 7000 }
const EDGE_PASSES = 2

// The phrase (zZoBTajfBuE 97.9-100.14 s, its second pass to 102.2 s averaged in): each half's level
// in dB at even steps along it, 3.3-5 kHz and 5-10 kHz.
const PHRASE_MS = 2240
const LOW_DB = [
	-32, -28, -29, -29, -30, -30, -30, -31, -31, -30, -32, -29, -30, -29, -29, -28, -28, -29, -28,
	-29, -29, -32, -33, -29, -27, -27, -27, -28, -28, -30, -28, -30, -31, -31, -36, -33, -35, -28,
	-29, -30, -28, -28, -29, -29, -29,
]
const HIGH_DB = [
	-33, -31, -31, -31, -32, -30, -31, -31, -31, -29, -32, -29, -29, -27, -27, -26, -26, -27, -27,
	-28, -29, -31, -33, -28, -28, -28, -26, -27, -27, -29, -28, -30, -32, -32, -36, -32, -33, -27,
	-28, -28, -27, -27, -29, -28, -28,
]
// The arc's share of the lower half at even steps along the phrase (zZoBTajfBuE 97.9-100.14 s):
// read so the render's mains fold depth in the lower half follows the clip's (scratch `cyc.ts`).
const ARC_SHARE = [
	0.6, 0.5, 0.12, 0.14, 0.18, 0.1, 0.1, 0.24, 0.22, 0.48, 0.5, 0.14, 0.36, 0.65, 0.14, 0.14, 0.15,
	0.2,
]

// The mains' rate, and the arc's pulse: a raised cosine `PULSE_MS` wide, a second one half a period
// on at `SECOND` of its height (zZoBTajfBuE 97.9-101.9 s folded on its period, scratch `profile.ts`).
const MAINS_HZ = 60
const PULSE_MS = 5
const SECOND = 0.3

// The spark sound fades in and out this long, so it starts and ends without a click of its own.
const EDGE_MS = 50

function edges(ms: number): Array<Knot> {
	const edge = Math.min(EDGE_MS, ms / 2)

	return [
		[0, 0],
		[edge, 1],
		[ms - edge, 1],
		[ms, 0],
	]
}

// `values`, even steps along the phrase, repeated along `ms` as knots, mapped by `map`.
function phrase(
	values: ReadonlyArray<number>,
	ms: number,
	map: (value: number) => number,
): Array<Knot> {
	const step_ms = PHRASE_MS / values.length
	const count = Math.ceil(ms / step_ms) + 1

	return Array.from({ length: count }, (_, index) => [
		index * step_ms,
		map(values[index % values.length] ?? 0),
	])
}

function amplitude(level_database: number): number {
	return DECADE ** (level_database / DB_PER_DECADE)
}

// One part's hiss `ms` long, held to the outer band, at unit rms: its level is the phrase's.
function hiss(spectrum: Spectrum, ms: number, seed: number): Samples {
	let out = body(
		spectrum,
		[
			[0, 1],
			[ms, 1],
		],
		seed,
	)

	for (let pass = 0; pass < EDGE_PASSES; pass += 1) out = banded(out, EDGES)

	return at_unit(out)
}

// A raised cosine `width` wide (in periods) around phase 0, `phase` in [0, 1).
function bump(phase: number, width: number): number {
	const off = phase < HALF ? phase : phase - 1

	return Math.abs(off) < width / 2 ? HALF + HALF * Math.cos((2 * Math.PI * off) / width) : 0
}

// The arc's gain at sample `index`: its pulse and the weaker one half a period on.
function pulse_at(index: number): number {
	const phase = ((index * MAINS_HZ) / SAMPLE_RATE) % 1
	const width = (PULSE_MS * MAINS_HZ) / MS_PER_SECOND

	return bump(phase, width) + SECOND * bump((phase + HALF) % 1, width)
}

// The arc's pulses' rms over one period, so the share of the lower half they take keeps its level.
function pulse_rms(): number {
	const period = Math.round(SAMPLE_RATE / MAINS_HZ)
	let sum = 0

	for (let index = 0; index < period; index += 1) sum += pulse_at(index) ** 2

	return Math.sqrt(sum / period)
}

// The lower half `ms` long: steady hiss and the arc's pulsed hiss, the arc's share along the phrase.
function lower(ms: number): Samples {
	const steady = hiss(LOW, ms, LOW_SEED)
	const arc = hiss(ARC, ms, ARC_SEED)
	const share = shaped(
		steady.map(() => 1),
		phrase(ARC_SHARE, ms, (value) => value),
	)
	const rms = pulse_rms()

	return steady.map((value, index) => {
		const part = share[index] ?? 0
		const pulsed = ((arc[index] ?? 0) * pulse_at(index)) / rms

		return Math.sqrt(1 - part) * value + Math.sqrt(part) * pulsed
	})
}

// The spark sound `ms` long: the two halves along the phrase, faded in and out.
function crackle_samples(ms: number): Samples {
	const low = shaped(lower(ms), phrase(LOW_DB, ms, amplitude))
	const high = shaped(hiss(HIGH, ms, HIGH_SEED), phrase(HIGH_DB, ms, amplitude))

	return shaped(
		low.map((value, index) => value + (high[index] ?? 0)),
		edges(ms),
	)
}

// The spark sound under a ROW `typing_ms` long at `peak`: from the switch-on's end, where the diode
// beep starts, to the typing's end; none on a row too short for a beep (`shortest_ms`).
function crackle_cues(peak: number, typing_ms: number, shortest_ms: number): Array<Cue> {
	const ms = typing_ms - SWITCH_ON_MS

	if (ms < shortest_ms) return []

	return [
		{ at_ms: SWITCH_ON_MS, sound: { peak, layers: [[{ samples: () => crackle_samples(ms) }]] } },
	]
}

const run_board_sound_flux_crackle = { MAINS_HZ, PHRASE_MS, crackle_cues, crackle_samples }

export { run_board_sound_flux_crackle }
