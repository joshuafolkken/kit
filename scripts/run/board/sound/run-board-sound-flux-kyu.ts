import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import type { Knot } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment } from './run-board-sound-voice'

// The time circuits' "kyu, kyu" as the date is set (ljlqltAzzKE 22.57-22.76 s) and as they switch off
// (ejleQd-l8Qg 16.58-16.84 s, clean, no dialogue; scratch `ev.mjs`): a falling chirp, then two alike
// units, each a falling tone on odd partials (the 7th and 9th, near 3 kHz, as loud as the fundamental)
// and a burst at 2.9-3.9 kHz with a steep fall from 1.1 kHz under it. The levels are the clean copy's,
// in its units (its click's loudest sample 0.745); the film clip has the same units 10 dB lower against
// its click, under its noise. Computed, never recorded.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a measured sound is its numbers */

const { body_of, tones_of } = run_board_sound_flux_body
const { rest } = run_board_sound_voice

// A falling tone: its pitch from `from_hz` to `to_hz` over its `ms`, the partials at `ratio` × pitch
// each held at its `level`, with short edges.
interface Glide {
	from_hz: number
	to_hz: number
	ms: number
	partials: ReadonlyArray<readonly [ratio: number, level: number]>
}

const EDGE_MS = 5

function held(level: number, ms: number): Array<Knot> {
	return [
		[0, 0],
		[EDGE_MS, level],
		[ms - EDGE_MS, level],
		[ms, 0],
	]
}

function glide({ from_hz, to_hz, ms, partials }: Glide): Segment {
	return tones_of(
		[
			[0, from_hz],
			[ms, to_hz],
		],
		partials.map(([ratio, level]) => ({ ratio, levels: held(level, ms) })),
	)
}

// A unit's tone: falling on its odd partials, as the clean copy has it.
const UNIT_TONE_MS = 40

function unit_tone(scale: number): Segment {
	return glide({
		from_hz: 440,
		to_hz: 405,
		ms: UNIT_TONE_MS,
		partials: [
			[1, 0.1 * scale],
			[3, 0.044 * scale],
			[5, 0.027 * scale],
			[7, 0.11 * scale],
			[9, 0.1 * scale],
		],
	})
}

// The burst: noise peaked at 3.4 kHz inside 2.9-3.9 kHz, so little leaks above it — on the clean copy
// (ejleQd-l8Qg 16.70 / 16.79 s) its in-band noise is 2.5 dB over the tone before it and the hiss over
// 3.9 kHz 9 dB under that tone; a flat band held to its edges leaked as much above 3.9 kHz as it kept.
// Its loudest stays under the confirm set's click, so each set keeps its level.
function unit_burst(scale: number): BodyPart {
	return {
		spectrum: [[2900, 3900, 0, { hz: 3400, q: 4.5 }]],
		knots: [
			[0, 0],
			[5, 1],
			[30, 0.8],
			[40, 0],
		],
		seed: 31,
		peak: 0.7 * scale,
	}
}

// The steep fall coming in under the burst and outlasting it, 1078 to 891 to 609 Hz and dying away
// (ejleQd-l8Qg 16.80-16.85 s), so the unit ends on its own release.
const FALL_AFTER_MS = 15
const FALL_MS = 45

function unit_fall(scale: number): Segment {
	const level = 0.06 * scale

	return tones_of(
		[
			[0, 1100],
			[FALL_MS, 560],
		],
		[
			{
				ratio: 1,
				levels: [
					[0, 0],
					[EDGE_MS, level],
					[20, level],
					[FALL_MS, 0],
				],
			},
		],
	)
}

// One unit: its tone, then its burst, the fall coming in under the burst.
function unit(scale: number): ReadonlyArray<ReadonlyArray<Segment>> {
	const after = rest(UNIT_TONE_MS)

	return [
		[unit_tone(scale)],
		[after, body_of(unit_burst(scale))],
		[after, rest(FALL_AFTER_MS), unit_fall(scale)],
	]
}

// A unit's length: its tone, then its fall to its end.
const UNIT_MS = UNIT_TONE_MS + FALL_AFTER_MS + FALL_MS

// Where a set's parts start (ms from the set's own start) and its leading chirp.
interface KyuSet {
	lead_at_ms: number
	lead: Glide
	units_at_ms: readonly [number, number]
	scale: number
}

// The two units alone, each at its moment from the start.
function unit_layers(units_at_ms: KyuSet['units_at_ms'], scale: number): Array<Array<Segment>> {
	return units_at_ms.flatMap((at_ms) => unit(scale).map((layer) => [rest(at_ms), ...layer]))
}

// The set's layers, each from the set's start.
function kyu_layers({ lead_at_ms, lead, units_at_ms, scale }: KyuSet): Array<Array<Segment>> {
	return [[rest(lead_at_ms), glide(lead)], ...unit_layers(units_at_ms, scale)]
}

const run_board_sound_flux_kyu = { UNIT_MS, kyu_layers, unit_burst, unit_layers }

export { run_board_sound_flux_kyu }
export type { Glide, KyuSet }
