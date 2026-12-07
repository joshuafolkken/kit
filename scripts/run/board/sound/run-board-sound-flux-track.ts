import { run_board_sound_filter, type Band } from './run-board-sound-filter'
import { run_board_sound_flux_body } from './run-board-sound-flux-body'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import type { Knot } from './run-board-sound-trace'
import { run_board_sound_voice } from './run-board-sound-voice'

// A clip's noise as it moves in time: each analysis band's loudness read off the clip at even steps
// (scratch `gen.mjs`: band rms in dB, the partials the tonal layers carry left out), rebuilt as
// band-held noise following its own row, so the spectrum changes when the clip's does. Computed, never
// recorded.

type Peak = NonNullable<Band['peak']>

// One band: its edges, its level in dB (rms, full scale 0) at each step, and where the clip's power
// is not even across it, its slope: the dB each of its geometric sub-bands stands off an even split
// (scratch `tilt.mjs`).
type BandRow = readonly [
	low_hz: number,
	high_hz: number,
	levels_db: ReadonlyArray<number>,
	slope_db?: ReadonlyArray<number>,
]

// A band's level flickering faster than its row's steps carry: from `from_ms`, the band starting at
// `low_hz` scaled by one plus a seeded random swing held to `rate_hz`, `depth` its rms (scratch
// `flutter.mjs`).
interface Flutter {
	low_hz: number
	from_ms: number
	rate_hz: { low_hz: number; high_hz: number }
	depth: number
}

// A band whose power gathers to one place in it: the band starting at `low_hz` held to a resonant peak,
// its level kept (scratch `low.mjs`) — throughout, or up to `to_ms` and even again across a short
// crossover (scratch `k7u-fit.ts`).
interface PeakUntil extends Peak {
	low_hz: number
	to_ms?: number
}

// A clip stretch's bands, a level each `step_ms`, the first at the stretch's start; `trim` scales the
// whole noise along its time (amplitude knots), where it lies under a pitched layer that carries the
// sound (the method's pitched-to-noise ratio per stage); `top_hz` is the clip's own cut-off, the
// bands' skirts held under it as the clip's are.
interface BandTrack {
	step_ms: number
	bands: ReadonlyArray<BandRow>
	seed: number
	trim?: ReadonlyArray<Knot>
	top_hz?: number
	flutter?: Flutter
	peak_until?: PeakUntil
}

const { silence_of } = run_board_sound_shape
const { sample_at } = run_board_sound_voice
const { held_to } = run_board_sound_flux_body
const MADE = new WeakMap<BandTrack, Samples>()
const BANG_SEED = 1955
// Where the clips' bangs are loudest.
const BANG_BAND = { low_hz: 20, high_hz: 1500 }
const DB_PER_DECADE = 20
const DECADE = 10
// Each sub-band's noise seeded apart from its neighbours'.
const SUB_SEED = 97
// The flutter's swing seeded apart from the bands'.
const FLUTTER_SEED = 31
// The cut-off's order, and the floor its high-pass leaves untouched.
const TOP_PASSES = 3
const TOP_FLOOR_HZ = 1
// The crossover from a band's peak back to even: short, so the peak ends where it is set to, long
// enough to leave no click.
const PEAK_END_MS = 20

function rms_of(samples: Samples): number {
	let sum = 0

	for (const value of samples) sum += value * value

	return Math.sqrt(sum / Math.max(1, samples.length))
}

// A band's row as amplitude knots.
function knots_of(levels_database: ReadonlyArray<number>, step_ms: number): Array<Knot> {
	return levels_database.map((level, index) => [index * step_ms, DECADE ** (level / DB_PER_DECADE)])
}

// `samples` at unit rms, as a new array.
function at_unit(samples: Samples): Samples {
	const rms = rms_of(samples) || 1

	return samples.map((value) => value / rms)
}

// A band's noise `ms` long: even across it, or its sub-bands each at its own dB off an even split.
function band_noise(
	band: { low_hz: number; high_hz: number },
	slope: ReadonlyArray<number> | undefined,
	ms: number,
	seed: number,
): Samples {
	const { low_hz, high_hz } = band

	if (slope === undefined) return at_unit(held_to(band, ms, seed))
	const ratio = (high_hz / low_hz) ** (1 / slope.length)
	const out = silence_of(sample_at(ms))

	for (const [index, offset_database] of slope.entries()) {
		const sub = { low_hz: low_hz * ratio ** index, high_hz: low_hz * ratio ** (index + 1) }
		const gain = DECADE ** (offset_database / DB_PER_DECADE)

		run_board_sound_voice.add_into(out, at_unit(held_to(sub, ms, seed + index * SUB_SEED)), 0, {
			gain,
			peak: 1,
			top: 1,
		})
	}

	return at_unit(out)
}

// `samples`, the band starting at `low_hz`, held to the track's peak where it names that band; up to
// its end where it has one: the two crossed over `PEAK_END_MS` ending there, each at unit rms so the
// level holds.
function peaked_until(samples: Samples, low_hz: number, until: PeakUntil | undefined): Samples {
	if (until?.low_hz !== low_hz) return samples
	const held = at_unit(run_board_sound_filter.peaked(samples, until))

	if (until.to_ms === undefined) return held
	const end = sample_at(until.to_ms)
	const ramp = sample_at(PEAK_END_MS)

	return samples.map((value, index) => {
		const share = Math.min(1, Math.max(0, (end - index) / ramp))

		return share * (held[index] ?? 0) + (1 - share) * value
	})
}

// One band's noise at unit rms, its rms following the band's row.
function band_samples(row: BandRow, track: BandTrack, seed: number): Samples {
	const [low_hz, high_hz, levels_database, slope] = row
	const ms = (levels_database.length - 1) * track.step_ms
	const even = band_noise({ low_hz, high_hz }, slope, ms, seed)
	const timed = peaked_until(even, low_hz, track.peak_until)

	return run_board_sound_flux_body.shaped(timed, knots_of(levels_database, track.step_ms))
}

// `samples` held under `top_hz` at the bands' own order (`run-board-sound-flux-body.ts` → `held_to`).
function under(samples: Samples, top_hz: number): Samples {
	let out = samples

	for (let pass = 0; pass < TOP_PASSES; pass += 1) {
		out = run_board_sound_filter.banded(out, { low_hz: TOP_FLOOR_HZ, high_hz: top_hz })
	}

	return out
}

// `samples`, the band `row`'s noise, flickering by the track's flutter where it names that band.
function fluttered(samples: Samples, row: BandRow, track: BandTrack): Samples {
	const { flutter } = track

	const [low_hz, , levels_database] = row

	if (flutter?.low_hz !== low_hz) return samples
	const from = sample_at(flutter.from_ms)
	const ms = (levels_database.length - 1) * track.step_ms - flutter.from_ms
	const swing = at_unit(held_to(flutter.rate_hz, ms, track.seed + FLUTTER_SEED))

	return samples.map((value, index) =>
		index < from ? value : value * (1 + flutter.depth * (swing[index - from] ?? 0)),
	)
}

// A track's flutter and peak each name their band by its low edge: one naming no band is refused,
// never left to do nothing.
function checked(track: BandTrack): void {
	const lows = new Set(track.bands.map(([low_hz]) => low_hz))

	for (const named of [track.flutter, track.peak_until]) {
		if (named !== undefined && !lows.has(named.low_hz)) {
			throw new Error(`band track: no band starts at ${String(named.low_hz)} Hz`)
		}
	}
}

function summed_bands(track: BandTrack): Samples {
	checked(track)
	const bands = track.bands.map((row, index) =>
		fluttered(band_samples(row, track, track.seed + index), row, track),
	)
	const out = silence_of(Math.max(0, ...bands.map((band) => band.length)))

	for (const band of bands) run_board_sound_voice.add_into(out, band, 0)
	const topped = track.top_hz === undefined ? out : under(out, track.top_hz)

	return track.trim === undefined ? topped : run_board_sound_flux_body.shaped(topped, track.trim)
}

// A track's bands summed, at the clip's own levels (full scale 1); made once a process, the same
// read-only array on every later call.
function track_samples(track: BandTrack): Samples {
	const known = MADE.get(track) ?? summed_bands(track)

	MADE.set(track, known)

	return known
}

// `samples` from `from_ms` to `to_ms`, as a new array.
function cut(samples: Samples, from_ms: number, to_ms: number): Samples {
	return samples.slice(sample_at(Math.max(0, from_ms)), sample_at(Math.max(0, to_ms)))
}

// A clip's bangs: a white burst at each of `starts`, `level` its loudest, dying away over `decay_ms` —
// the sharp attack a level each step smooths away.
function bangs(starts: ReadonlyArray<number>, level: number, decay_ms: number): Samples {
	const out = silence_of(sample_at(Math.max(0, ...starts) + decay_ms))

	for (const [index, at] of starts.entries()) {
		const burst = run_board_sound_filter.banded(
			run_board_sound_shape.noise(decay_ms, decay_ms, BANG_SEED + index),
			BANG_BAND,
		)

		run_board_sound_voice.add_into(out, burst, sample_at(at), { gain: level, peak: 1, top: 1 })
	}

	return out
}

const run_board_sound_flux_track = { at_unit, bangs, cut, track_samples, under }

export { run_board_sound_flux_track }
export type { BandRow, BandTrack, Flutter }
