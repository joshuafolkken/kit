import { describe, expect, it } from 'vitest'
import {
	run_board_sound_flux_track,
	type BandRow,
	type BandTrack,
} from './run-board-sound-flux-track'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'

// A clip's noise rebuilt from its band levels, its bangs, and the cuts the board's moments make of it.

const { at_unit, bangs, cut, track_samples, under } = run_board_sound_flux_track
const { SAMPLE_RATE } = run_board_sound_shape
const MS_PER_SECOND = 1000
const FULL_TURN = Math.PI + Math.PI
const TRACK = {
	step_ms: 50,
	seed: 7,
	bands: [[150, 500, [-30, -20, -40]] as const],
}
// Two bands held level for a second: the low one a band's flutter or peak names, the other left alone.
const STEPS = 21
const LOW: BandRow = [20, 150, Array.from({ length: STEPS }, () => -20)]
const OTHER: BandRow = [500, 1500, Array.from({ length: STEPS }, () => -20)]
const FLUTTER = { low_hz: 20, from_ms: 400, rate_hz: { low_hz: 8, high_hz: 32 }, depth: 0.2 }
const PEAK = { low_hz: 20, hz: 140, q: 1 }
const PEAK_TO_MS = 500
const NO_LOW_BAND = 'no band starts at 20 Hz'
// The crossover's own length, and the window a level is read over before it.
const CROSSOVER_MS = 20
const WINDOW_MS = 100
const LEVEL_DB_TOLERANCE = 3
const RMS_DB_TOLERANCE = 0.5
const STEP_TOLERANCE = 2

function samples_in(ms: number): number {
	return Math.round((ms * SAMPLE_RATE) / MS_PER_SECOND)
}

function track_of(bands: ReadonlyArray<BandRow>, extra: Partial<BandTrack> = {}): BandTrack {
	return { step_ms: 50, seed: 11, bands, ...extra }
}

function rms_of(samples: Samples): number {
	return Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length)
}

function decibels(ratio: number): number {
	return 20 * Math.log10(ratio)
}

function difference(left: Samples, right: ReadonlyArray<number> | Samples): Array<number> {
	return Array.from(left, (value, index) => value - (right[index] ?? 0))
}

function rendered(bands: ReadonlyArray<BandRow>, extra: Partial<BandTrack> = {}): Samples {
	return track_samples(track_of(bands, extra))
}

// What `extra` changes in the track of `bands`.
function change_of(bands: ReadonlyArray<BandRow>, extra: Partial<BandTrack>): Float64Array {
	const plain = rendered(bands)

	return Float64Array.from(difference(rendered(bands, extra), plain))
}

function largest(values: ReadonlyArray<number>): number {
	return Math.max(...values.map((value) => Math.abs(value)))
}

// The largest gap between two changes.
function residual(left: Samples, right: Samples): number {
	return largest(difference(left, right))
}

// How far `left`'s rms stands off `right`'s, in dB either way.
function level_offset(left: Samples, right: Samples): number {
	return Math.abs(decibels(rms_of(left) / rms_of(right)))
}

// The level of `left` against `right` in dB, a window at a time up to `to`.
function window_levels(left: Samples, right: Samples, to: number): Array<number> {
	const window = samples_in(WINDOW_MS)
	const count = Math.floor(to / window)

	return Array.from({ length: count }, (_, index) => {
		const [from, end] = [index * window, (index + 1) * window]

		return level_offset(left.subarray(from, end), right.subarray(from, end))
	})
}

function largest_step(samples: Samples): number {
	let top = 0

	for (let index = 1; index < samples.length; index += 1) {
		top = Math.max(top, Math.abs((samples[index] ?? 0) - (samples[index - 1] ?? 0)))
	}

	return top
}

describe('run_board_sound_flux_track', () => {
	it('cuts a stretch out by its moments', () => {
		const samples = new Float64Array(samples_in(1000)).fill(1)

		expect(cut(samples, 200, 700)).toHaveLength(samples_in(500))
		expect(cut(samples, -50, 100)).toHaveLength(samples_in(100))
	})

	it('bangs at each start, silent before the first', () => {
		const out = bangs([100, 300], 0.5, 60)

		expect(out).toHaveLength(samples_in(360))
		expect(out.slice(0, samples_in(100)).every((value) => value === 0)).toBe(true)
		expect(out.slice(samples_in(100)).some((value) => value !== 0)).toBe(true)
	})

	it('rebuilds a track once and hands the same samples back', () => {
		const once = track_samples(TRACK)

		expect(track_samples(TRACK)).toBe(once)
		expect(once.some((value) => value !== 0)).toBe(true)
	})

	it('scales samples to unit rms, and holds them under a cut-off', () => {
		const tone = Float64Array.from({ length: samples_in(200) }, (_, index) =>
			Math.sin((FULL_TURN * 10_000 * index) / SAMPLE_RATE),
		)

		expect(rms_of(at_unit(tone))).toBeCloseTo(1)
		expect(rms_of(under(tone, 2000))).toBeLessThan(rms_of(tone) / 100)
	})
})

describe('run_board_sound_flux_track — a band’s flutter', () => {
	it('swings the same way every time, from its start, on its own band only', () => {
		const change = change_of([LOW, OTHER], { flutter: FLUTTER })
		const from = samples_in(FLUTTER.from_ms)

		expect(change_of([LOW, OTHER], { flutter: FLUTTER })).toStrictEqual(change)
		expect(largest([...change.subarray(0, from)])).toBe(0)
		expect(largest([...change.subarray(from)])).toBeGreaterThan(0)
		expect(residual(change, change_of([LOW], { flutter: FLUTTER }))).toBeLessThan(1e-9)
	})
})

describe('run_board_sound_flux_track — a flutter or a peak naming no band', () => {
	it('refuses a flutter on a band the track does not have', () => {
		expect(() => rendered([OTHER], { flutter: FLUTTER })).toThrow(NO_LOW_BAND)
	})

	it('refuses a peak on a band the track does not have', () => {
		expect(() => rendered([OTHER], { peak_until: PEAK })).toThrow(NO_LOW_BAND)
	})
})

describe('run_board_sound_flux_track — a band’s peak', () => {
	it('keeps the band’s rms where it peaks throughout', () => {
		const plain = rendered([LOW])
		const peaked = rendered([LOW], { peak_until: PEAK })

		expect(peaked).not.toStrictEqual(plain)
		expect(level_offset(peaked, plain)).toBeLessThan(RMS_DB_TOLERANCE)
	})

	it('ends at its time: the same samples after it, the level before it, no step across', () => {
		const until = { ...PEAK, to_ms: PEAK_TO_MS }
		const plain = rendered([LOW])
		const peaked = rendered([LOW], { peak_until: until })
		const end = samples_in(PEAK_TO_MS)
		const crossover = samples_in(CROSSOVER_MS)
		const crossing = peaked.subarray(end - crossover - 1, end + 1)

		expect(peaked.subarray(end)).toStrictEqual(plain.subarray(end))
		expect(largest(window_levels(peaked, plain, end - crossover))).toBeLessThan(LEVEL_DB_TOLERANCE)
		expect(largest_step(crossing)).toBeLessThan(largest_step(peaked) * STEP_TOLERANCE)
	})

	it('leaves another band as it is', () => {
		const until = { ...PEAK, to_ms: PEAK_TO_MS }
		const both = change_of([LOW, OTHER], { peak_until: until })

		expect(largest([...both])).toBeGreaterThan(0)
		expect(residual(both, change_of([LOW], { peak_until: until }))).toBeLessThan(1e-9)
	})
})
