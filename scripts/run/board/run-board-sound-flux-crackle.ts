import { run_board_sound_click } from './run-board-sound-click'
import { run_board_sound_filter, type Band } from './run-board-sound-filter'
import { run_board_sound_flux_body, type Spectrum } from './run-board-sound-flux-body'
import { run_board_sound_flux_switch_on } from './run-board-sound-flux-switch-on'
import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import type { Knot } from './run-board-sound-trace'
import { run_board_sound_voice } from './run-board-sound-voice'

// The interior's crackle under a ROW's diode beep: zZoBTajfBuE 97.6-102 s (the flux capacitor, no
// dialogue), the faint crackle the user hears in the car. A steady noise bed over 3-8 kHz with short
// clicks on it, the clicks loudest near 4 kHz, at no steady rhythm (scratch `crackle-*.mjs`). Made
// from seeds for the row's length, so it neither loops nor seams. Computed, never recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { body, shaped } = run_board_sound_flux_body
const { SAMPLE_RATE, silence } = run_board_sound_shape
const { add_into } = run_board_sound_voice
const { banded } = run_board_sound_filter
const { SWITCH_ON_MS } = run_board_sound_flux_switch_on
const MS_PER_SECOND = 1000
const DB_PER_DECADE = 20
const DECADE = 10

// The bed between the clicks: its loudness per hertz in each band against the 3-4 kHz band's
// (zZoBTajfBuE 97.6-102 s, the frames free of clicks).
const BED: Spectrum = [
	[3300, 4000, 0],
	[4000, 5000, -1],
	[5000, 6000, -1],
	[6000, 8000, -1],
	[8000, 10_000, -24],
]
const BED_SEED = 31
const BED_EDGES: Band = { low_hz: 2800, high_hz: 7000 }
const BED_EDGE_PASSES = 2

// A click: one impulse rung through its band (zZoBTajfBuE 97.6-102 s: shorter than the beep's ramp at
// half its level, loudest over the bed just before it at 2.5-4.5 kHz, a little over it elsewhere).
const CLICK_BAND: Band = { low_hz: 2500, high_hz: 5000, peak: { hz: 4000, q: 3 } }
const CLICK_SEED = 41
// The time from one click to the next, drawn evenly between these (the clip's intervals, the
// shortest to the upper quartile), and each click's level drawn evenly over this many dB under the
// loudest.
const CLICK_GAP_MS: readonly [number, number] = [12, 40]
const CLICK_SPREAD_DB = 6
// The loudest click against the bed's noise, as the clip has them.
const CLICK_GAIN = 1.2

// The crackle fades in and out this long, so it starts and ends without a click of its own.
const EDGE_MS = 50

type Random = () => number

function sample_of(ms: number): number {
	return Math.round((ms * SAMPLE_RATE) / MS_PER_SECOND)
}

// One click's level and sign: under the loudest by a drawn share of the spread.
function click_level(random: Random): number {
	const sign = random() < 0.5 ? -1 : 1

	return sign * CLICK_GAIN * DECADE ** ((-CLICK_SPREAD_DB * random()) / DB_PER_DECADE)
}

// The clicks `ms` long: an impulse at each drawn time, rung through the click band.
function clicks(ms: number): Samples {
	const out = silence(ms)
	const random = run_board_sound_click.seeded(CLICK_SEED)
	const [shortest, longest] = CLICK_GAP_MS
	let at_ms = shortest * random()

	while (at_ms < ms) {
		add_into(out, Float64Array.of(click_level(random)), sample_of(at_ms))
		at_ms += shortest + (longest - shortest) * random()
	}

	return banded(out, CLICK_BAND)
}

function edges(ms: number): Array<Knot> {
	const edge = Math.min(EDGE_MS, ms / 2)

	return [
		[0, 0],
		[edge, 1],
		[ms - edge, 1],
		[ms, 0],
	]
}

// The bed `ms` long, held once more to its outer band so its edges fall as steeply as the clip's.
function bed(ms: number): Samples {
	const held: ReadonlyArray<Knot> = [
		[0, 1],
		[ms, 1],
	]
	let out = body(BED, held, BED_SEED)

	for (let pass = 0; pass < BED_EDGE_PASSES; pass += 1) out = banded(out, BED_EDGES)

	return out
}

// The crackle `ms` long: the bed and the clicks together, faded in and out.
function crackle_samples(ms: number): Samples {
	const out = bed(ms)

	add_into(out, clicks(ms), 0)

	return shaped(out, edges(ms))
}

// The crackle under a ROW `typing_ms` long at `peak`: from the switch-on's end, where the diode beep
// starts, to the typing's end; none on a row too short for a beep (`shortest_ms`).
function crackle_cues(peak: number, typing_ms: number, shortest_ms: number): Array<Cue> {
	const ms = typing_ms - SWITCH_ON_MS

	if (ms < shortest_ms) return []

	return [
		{ at_ms: SWITCH_ON_MS, sound: { peak, layers: [[{ samples: () => crackle_samples(ms) }]] } },
	]
}

const run_board_sound_flux_crackle = { crackle_cues, crackle_samples }

export { run_board_sound_flux_crackle }
