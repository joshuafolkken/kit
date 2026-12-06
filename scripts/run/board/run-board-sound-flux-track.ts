import { run_board_sound_filter } from './run-board-sound-filter'
import { run_board_sound_flux_body } from './run-board-sound-flux-body'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import type { Knot } from './run-board-sound-trace'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// A clip's noise as it moves in time: each analysis band's loudness read off the clip at even steps
// (scratch `gen.mjs`: band rms in dB, the partials the tonal layers carry left out), rebuilt as
// band-held noise following its own row, so the spectrum changes when the clip's does. Computed, never
// recorded.

// One band: its edges and its level in dB (rms, full scale 0) at each step.
type BandRow = readonly [low_hz: number, high_hz: number, levels_db: ReadonlyArray<number>]

// A clip stretch's bands, a level each `step_ms`, the first at the stretch's start.
interface BandTrack {
	step_ms: number
	bands: ReadonlyArray<BandRow>
	seed: number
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

function rms_of(samples: Samples): number {
	let sum = 0

	for (const value of samples) sum += value * value

	return Math.sqrt(sum / Math.max(1, samples.length))
}

// A band's row as amplitude knots.
function knots_of(levels_database: ReadonlyArray<number>, step_ms: number): Array<Knot> {
	return levels_database.map((level, index) => [index * step_ms, DECADE ** (level / DB_PER_DECADE)])
}

// One band's noise at unit rms, its rms following the band's row.
function band_samples(row: BandRow, step_ms: number, seed: number): Samples {
	const [low_hz, high_hz, levels_database] = row
	const ms = (levels_database.length - 1) * step_ms
	const noise = held_to({ low_hz, high_hz }, ms, seed)
	const unit = rms_of(noise) || 1

	return run_board_sound_flux_body.shaped(
		noise.map((value) => value / unit),
		knots_of(levels_database, step_ms),
	)
}

function summed_bands(track: BandTrack): Samples {
	const bands = track.bands.map((row, index) =>
		band_samples(row, track.step_ms, track.seed + index),
	)
	const out = silence_of(Math.max(0, ...bands.map((band) => band.length)))

	for (const band of bands) run_board_sound_voice.add_into(out, band, 0)

	return out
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

// `sound` ending at `ms`, falling to silence over its last `fade_ms`: a sound whose source leaves the
// picture there. Its loudest sample stays where it was, so its level beside the others holds.
function ended(sound: Sound, ms: number, fade_ms: number): Sound {
	function samples(): Samples {
		const kept = cut(run_board_sound_voice.sound_samples(sound), 0, ms)
		const fade_from = kept.length - sample_at(fade_ms)

		return kept.map((value, index) =>
			index < fade_from ? value : (value * (kept.length - index)) / (kept.length - fade_from),
		)
	}

	return { peak: sound.peak, layers: [[{ samples }]] }
}

const run_board_sound_flux_track = { bangs, cut, ended, track_samples }

export { run_board_sound_flux_track }
export type { BandRow, BandTrack }
