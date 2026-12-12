import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// A partial traced through breakpoints, as a film sound's partial is read on its spectrogram: a pitch
// track and a level track, each a few knots — the pitch moving by even ratios between two knots, the
// level by even steps. A family of partials shares one pitch track, each at its `ratio` of it (a
// harmonic, a slightly lower double), or mirrored below `mirror_hz` (an image the original carries above
// its band). Sines; computed, never recorded.

type Knot = readonly [ms: number, value: number]

// A partial on a pitch track: its share of the track's pitch, its level knots (the partial lasts to
// the last), and the pitch it is mirrored below where given.
interface Partial {
	ratio: number
	levels: ReadonlyArray<Knot>
	mirror_hz?: number
}

const { SAMPLE_RATE, silence, silence_of } = run_board_sound_shape
const MS_PER_SECOND = 1000
const RADIANS_PER_CYCLE = Math.PI + Math.PI
const NO_KNOT: Knot = [0, 0]
// The knots a stretch lies between: the one at or before a moment and the next.
const PAIR = 2

// The knot at or before `ms` (-1 before the first): a walk forward from `from`, the knots in order, so
// a caller reading moments in order carries it on instead of searching every knot each time.
function last_at_or_before(knots: ReadonlyArray<Knot>, ms: number, from = -1): number {
	let index = from

	while ((knots[index + 1]?.[0] ?? Infinity) <= ms) index += 1

	return index
}

// The knots a stretch lies between from the knot at or before it, clamped to the first and the last.
function pair_from(knots: ReadonlyArray<Knot>, last: number): [Knot, Knot] {
	const index = Math.max(0, Math.min(last, knots.length - PAIR))
	const from = knots[index] ?? NO_KNOT

	return [from, knots[index + 1] ?? from]
}

// How far `ms` lies from `from` to `to`, 0 to 1.
function share_of(from: Knot, to: Knot, ms: number): number {
	const span = to[0] - from[0]

	return span <= 0 ? 0 : Math.min(1, Math.max(0, (ms - from[0]) / span))
}

// The level at `ms` from `last`, the knot at or before it (`last_at_or_before`), moving by even steps
// between knots.
function level_from(knots: ReadonlyArray<Knot>, last: number, ms: number): number {
	const [from, to] = pair_from(knots, last)

	return from[1] + (to[1] - from[1]) * share_of(from, to, ms)
}

// The level at `ms`, moving by even steps between knots.
function level_at(knots: ReadonlyArray<Knot>, ms: number): number {
	return level_from(knots, last_at_or_before(knots, ms), ms)
}

// The pitch at `ms` from `last`, the knot at or before it (`last_at_or_before`), moving by even ratios
// between knots.
function pitch_from(knots: ReadonlyArray<Knot>, last: number, ms: number): number {
	const [from, to] = pair_from(knots, last)

	return from[1] * (to[1] / from[1]) ** share_of(from, to, ms)
}

// The pitch at `ms`, moving by even ratios between knots.
function pitch_at(knots: ReadonlyArray<Knot>, ms: number): number {
	return pitch_from(knots, last_at_or_before(knots, ms), ms)
}

function partial_hz(partial: Partial, pitch_hz: number): number {
	const hz = pitch_hz * partial.ratio

	return partial.mirror_hz === undefined ? hz : partial.mirror_hz - hz
}

// Where a partial's walk stands: the pitch and level knots at or before the last sample, and its phase.
interface Cursor {
	pitch: number
	level: number
	phase: number
}

// The partial's sample at `ms`, `cursor` moved on to it: the knots carried on from the last sample's,
// so a long track costs its samples, not samples × knots.
function sample_at(
	cursor: Cursor,
	pitch: ReadonlyArray<Knot>,
	partial: Partial,
	ms: number,
): number {
	const { levels } = partial

	cursor.pitch = last_at_or_before(pitch, ms, cursor.pitch)
	cursor.level = last_at_or_before(levels, ms, cursor.level)
	cursor.phase =
		(cursor.phase + partial_hz(partial, pitch_from(pitch, cursor.pitch, ms)) / SAMPLE_RATE) % 1

	return Math.sin(RADIANS_PER_CYCLE * cursor.phase) * level_from(levels, cursor.level, ms)
}

// One partial's samples, its phase running on so its glide never jumps.
function traced(pitch: ReadonlyArray<Knot>, partial: Partial): Samples {
	const out = silence(partial.levels.at(-1)?.[0] ?? 0)
	const cursor = { pitch: -1, level: -1, phase: 0 }

	for (let index = 0; index < out.length; index += 1) {
		out[index] = sample_at(cursor, pitch, partial, (index * MS_PER_SECOND) / SAMPLE_RATE)
	}

	return out
}

// A family of partials on one pitch track, summed.
function family(pitch: ReadonlyArray<Knot>, partials: ReadonlyArray<Partial>): Samples {
	const parts = partials.map((partial) => traced(pitch, partial))
	const out = silence_of(Math.max(0, ...parts.map((part) => part.length)))

	for (const part of parts) run_board_sound_voice.add_into(out, part, 0)

	return out
}

const run_board_sound_trace = { family, last_at_or_before, level_at, level_from, pitch_at, traced }

export { run_board_sound_trace }
export type { Knot, Partial }
