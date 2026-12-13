import { run_board_sound_ear_fft, type Band } from './run-board-sound-ear-fft'
import type { Samples } from './run-board-sound-shape'

// Tonal lines under `josh board:ear` (joshuafolkken/kit#9627), promoted from the fitters' scratch
// `ear.ts`: a frame's lines over its local noise floor, the strongest held line tracked over time
// (sweeps, a glide's steps, FM depth in cents) and how far a line stands over the rest of its band
// ([check](theme-sound-check.md) → "Lessons from ear reviews" 5, 14 and 15).

interface Line {
	hz: number
	// The line's bin level in dB.
	db: number
}

interface TrackPoint {
	at_ms: number
	hz: number
}

interface Sweep {
	start_hz: number
	end_hz: number
	// The largest change between successive track points.
	largest_step_cents: number
	// Half the peak-to-peak of the track's departure from its straight-line fit in cents over time.
	fm_depth_cents: number
}

const { power_spectrum, decibels, hz_of, bin_of, at, is_local_peak, band_power, vertex_offset } =
	run_board_sound_ear_fft
const { quantile, samples_of } = run_board_sound_ear_fft
const HALF = 0.5
// The floor at a bin is the lower quartile of the bins within the frame size / this either side,
// scaled to the mean: the lower quartile of noise power (exponential) is −ln(3/4) of its mean.
const FLOOR_SPAN_DIVISOR = 85
const FLOOR_QUANTILE = 0.25
const FLOOR_QUANTILE_SHARE = -Math.log(1 - FLOOR_QUANTILE)
const LINE_OVER_FLOOR = 10
const LINE_LOW_HZ = 150
const LINE_HIGH_HZ = 20_000
const LINE_BAND: Band = [LINE_LOW_HZ, LINE_HIGH_HZ]
const TRACK_STEP_MS = 5
const TRACK_FRAME = 2048
// A line is held when a line within this share of its Hz stands in an adjacent frame.
const HELD_SHARE = 0.03
const MEDIAN_SPAN = 3
// The band a line's prominence is measured against, as a share either side of its Hz.
const PROMINENCE_SHARE = 0.2
// A Hann line's main lobe, in bins either side of its peak.
const LINE_HALF_BINS = 2
const CENTS_PER_OCTAVE = 1200
const SQUARE = 2

// The local noise power around `bin` of a frame `size` long.
function noise_floor(power: Float64Array, size: number, bin: number): number {
	const span = Math.round(size / FLOOR_SPAN_DIVISOR)
	const around = power.subarray(Math.max(0, bin - span), bin + span + 1)

	return quantile(around, FLOOR_QUANTILE) / FLOOR_QUANTILE_SHARE
}

function is_line(power: Float64Array, size: number, bin: number): boolean {
	return (
		is_local_peak(power, bin) && at(power, bin) > LINE_OVER_FLOOR * noise_floor(power, size, bin)
	)
}

// The lines of `power`, a frame `size` long's spectrum, within `LINE_BAND`, Hz by the parabola
// through their dB levels.
function lines_of(power: Float64Array, size: number): Array<Line> {
	const levels = power.map((value) => decibels(value))
	const last = Math.min(bin_of(LINE_BAND[1], size), power.length - 1)
	const lines: Array<Line> = []

	for (let bin = bin_of(LINE_BAND[0], size); bin < last; bin += 1) {
		if (!is_line(power, size, bin)) continue
		lines.push({ hz: hz_of(bin + vertex_offset(levels, bin), size), db: at(levels, bin) })
	}

	return lines
}

// The spectrum of the track frame centred `at_ms` into `samples`.
function frame_power(samples: Samples, at_ms: number): Float64Array {
	return power_spectrum(samples, samples_of(at_ms) - TRACK_FRAME * HALF, TRACK_FRAME)
}

// Each track frame's spectrum, one per `TRACK_STEP_MS`.
function frame_powers(samples: Samples): Array<Float64Array> {
	const frames = Math.ceil(samples.length / samples_of(TRACK_STEP_MS))

	return Array.from({ length: frames }, (_, frame) => frame_power(samples, frame * TRACK_STEP_MS))
}

function is_near(line: Line, other: Line): boolean {
	return Math.abs(other.hz / line.hz - 1) <= HELD_SHARE
}

// The strongest of `lines` with a line near it among `neighbours`.
function held_line(lines: ReadonlyArray<Line>, neighbours: ReadonlyArray<Line>): Line | undefined {
	const held = lines.filter((line) => neighbours.some((other) => is_near(line, other)))

	return held.toSorted((first, second) => second.db - first.db)[0]
}

// Each point's Hz as the median of it and its neighbours; the ends keep theirs.
function smoothed(points: ReadonlyArray<TrackPoint>): Array<TrackPoint> {
	return points.map((point, index) => {
		const around = points.slice(Math.max(0, index - 1), index + MEDIAN_SPAN - 1)
		const sorted = around.map((other) => other.hz).toSorted((first, second) => first - second)
		const hz = sorted.length === MEDIAN_SPAN ? at(sorted, 1) : point.hz

		return { at_ms: point.at_ms, hz }
	})
}

// The strongest held line per `TRACK_STEP_MS`, smoothed by a median of three; frames without one
// are left out.
function track(samples: Samples): Array<TrackPoint> {
	const frames = frame_powers(samples).map((power) => lines_of(power, TRACK_FRAME))
	const points = frames.map((lines, frame) => {
		const neighbours = [...(frames[frame - 1] ?? []), ...(frames[frame + 1] ?? [])]

		return { at_ms: frame * TRACK_STEP_MS, hz: held_line(lines, neighbours)?.hz ?? 0 }
	})

	return smoothed(points.filter((point) => point.hz > 0))
}

// The power of the line at `hz` in `power`, its main lobe's bins.
function line_power(power: Float64Array, size: number, hz: number): number {
	const width = hz_of(LINE_HALF_BINS + HALF, size)

	return band_power(power, size, [hz - width, hz + width])
}

// How far the line at `hz`, `at_ms` into `samples`, stands over the rest of its band in dB.
function prominence(samples: Samples, at_ms: number, hz: number): number {
	const power = frame_power(samples, at_ms)
	const line = line_power(power, TRACK_FRAME, hz)
	const band = band_power(power, TRACK_FRAME, [
		hz * (1 - PROMINENCE_SHARE),
		hz * (1 + PROMINENCE_SHARE),
	])

	return decibels(line) - decibels(band - line)
}

function cents(hz: number, reference_hz: number): number {
	return CENTS_PER_OCTAVE * Math.log2(hz / reference_hz)
}

function largest_step(values: ReadonlyArray<number>): number {
	return Math.max(0, ...values.slice(1).map((value, index) => Math.abs(value - at(values, index))))
}

function mean(values: ReadonlyArray<number>): number {
	return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)
}

// The least-squares line through (`times`, `values`) as [slope, intercept].
function fitted(times: ReadonlyArray<number>, values: ReadonlyArray<number>): [number, number] {
	const time_mean = mean(times)
	const value_mean = mean(values)
	const spread = times.reduce((sum, time) => sum + (time - time_mean) ** SQUARE, 0)
	const product = times.reduce(
		(sum, time, index) => sum + (time - time_mean) * (at(values, index) - value_mean),
		0,
	)
	const slope = spread === 0 ? 0 : product / spread

	return [slope, value_mean - slope * time_mean]
}

function fm_depth(times: ReadonlyArray<number>, values: ReadonlyArray<number>): number {
	const [slope, intercept] = fitted(times, values)
	const residual = values.map((value, index) => value - (slope * at(times, index) + intercept))

	return (Math.max(...residual) - Math.min(...residual)) * HALF
}

// The track's start and end, its largest step and its FM depth; undefined for an empty track.
function sweep(points: ReadonlyArray<TrackPoint>): Sweep | undefined {
	const [first] = points
	const last = points.at(-1)

	if (first === undefined || last === undefined) return undefined

	const values = points.map((point) => cents(point.hz, first.hz))
	const times = points.map((point) => point.at_ms)

	return {
		start_hz: first.hz,
		end_hz: last.hz,
		largest_step_cents: largest_step(values),
		fm_depth_cents: fm_depth(times, values),
	}
}

const run_board_sound_ear_lines = {
	TRACK_FRAME,
	TRACK_STEP_MS,
	lines_of,
	frame_powers,
	line_power,
	track,
	prominence,
	sweep,
	cents,
}

export { run_board_sound_ear_lines, type Line, type Sweep, type TrackPoint }
