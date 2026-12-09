import { run_board_sound_filter, type Band } from './run-board-sound-filter'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_trace, type Knot, type Partial } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment } from './run-board-sound-voice'

// A measured noise body: the clip's loudness per band (the bands the analysis reads: 20-150-500-1500-
// 4000-10 000-20 000 Hz) as band-held noise, each at its level in dB, shaped by the clip's loudness
// knots. How the flux sounds rebuild a film sound whose loudness is mostly noise (a crackle, a roar, a
// door) from its numbers; a pitched part rides beside it as a traced family. Computed, never recorded.

// Each band of a body: its edges and its level in dB, and where given a resonant peak inside it
// (`run-board-sound-filter.ts` → `Band.peak`) for a band that falls away on both sides of its centre.
type Spectrum = ReadonlyArray<
	readonly [low_hz: number, high_hz: number, level_db: number, peak?: Band['peak']]
>

// One measured stretch of a clip: its bands, its loudness knots, its noise seed and its loudest sample;
// where `order` is given, its bands' edges at that Butterworth order (`run-board-sound-filter.ts` →
// `Band.order`), else at third order; where `glide` is given too, its bands' edges moving by its ratio
// knots (ms from its start, by even ratios between knots), as a sound played ever slower moves its noise
// with its lines.
interface BodyPart {
	spectrum: Spectrum
	knots: ReadonlyArray<Knot>
	seed: number
	peak: number
	order?: number
	glide?: ReadonlyArray<Knot>
}

// How a body's band edges fall: their Butterworth order and their glide, where given.
type Edges = Pick<BodyPart, 'glide' | 'order'>

const { SAMPLE_RATE, noise, silence } = run_board_sound_shape
const { last_at_or_before, level_from, pitch_at } = run_board_sound_trace
const { add_into } = run_board_sound_voice
const MS_PER_SECOND = 1000
const DB_PER_DECADE = 20
const DECADE = 10
// Held: noise held to its end, its shape given by its knots.
const HELD_MS = 600_000
const BAND_PASSES = 3

// `samples` shaped by level `knots` along its length, as a new array: the knot at or before each sample
// carried on from the last sample's, the samples running forward in time.
function shaped(samples: Samples, knots: ReadonlyArray<Knot>): Samples {
	let last = -1

	return samples.map((value, index) => {
		const ms = (index * MS_PER_SECOND) / SAMPLE_RATE

		last = last_at_or_before(knots, ms, last)

		return value * level_from(knots, last, ms)
	})
}

// Noise `ms` long held to a band three times over, so its edges fall at third order and the bands of
// a body overlap little; once where the band gives its own `order`.
function held_to(band: Band, ms: number, seed: number): Samples {
	const passes = band.order === undefined ? BAND_PASSES : 1
	let out = noise(ms, HELD_MS, seed)

	for (let pass = 0; pass < passes; pass += 1) out = run_board_sound_filter.banded(out, band)

	return out
}

// `glide`'s ratio ms by ms over `ms`, as a band's `glide` takes it.
function ratios_of(glide: ReadonlyArray<Knot>, ms: number): Array<number> {
	return Array.from({ length: Math.ceil(ms) + 1 }, (_, at) => pitch_at(glide, at))
}

// A band between `bounds`, with its `peak` and its edges at `edges`' order and glide where given, the
// glide read over `ms`.
function band_of(bounds: Band, peak: Band['peak'], edges: Edges, ms: number): Band {
	const ordered = edges.order === undefined ? bounds : { ...bounds, order: edges.order }
	const glided =
		edges.glide === undefined ? ordered : { ...ordered, glide: ratios_of(edges.glide, ms) }

	return peak === undefined ? glided : { ...glided, peak }
}

// A body: band-held noise per band of `spectrum` at its level, lasting to the last of `knots` and
// shaped by them; each band's noise seeded from `seed` on, its edges at `edges`' order and glide where
// given.
function body(
	spectrum: Spectrum,
	knots: ReadonlyArray<Knot>,
	seed: number,
	edges: Edges = {},
): Samples {
	const ms = knots.at(-1)?.[0] ?? 0
	const out = silence(ms)

	for (const [index, [low_hz, high_hz, level_database, peak]] of spectrum.entries()) {
		const band = held_to(band_of({ low_hz, high_hz }, peak, edges, ms), ms, seed + index)

		add_into(out, band, 0, { gain: DECADE ** (level_database / DB_PER_DECADE), peak: 1, top: 1 })
	}

	return shaped(out, knots)
}

// `samples` scaled so its loudest sample is `peak`, as a new array.
function at_peak(samples: Samples, peak: number): Samples {
	let top = 0

	for (const value of samples) top = Math.max(top, Math.abs(value))

	return top === 0 ? samples : samples.map((value) => (value * peak) / top)
}

// A body as a segment, its loudest sample at the clip's own `peak` for that stretch, so the parts of one
// film sound keep the clip's balance.
function body_of(part: BodyPart): Segment {
	return {
		samples: () => at_peak(body(part.spectrum, part.knots, part.seed, part), part.peak),
	}
}

// Sine partials on one pitch track as a segment, each at the clip's own amplitude (full scale 1).
function tones_of(pitch: ReadonlyArray<Knot>, partials: ReadonlyArray<Partial>): Segment {
	return { samples: () => run_board_sound_trace.family(pitch, partials) }
}

const run_board_sound_flux_body = { at_peak, body, body_of, held_to, shaped, tones_of }

export { run_board_sound_flux_body }
export type { BodyPart, Spectrum }
