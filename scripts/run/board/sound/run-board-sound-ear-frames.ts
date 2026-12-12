import { run_board_sound_ear_fft, type Band } from './run-board-sound-ear-fft'
import type { Samples } from './run-board-sound-shape'

// Short-frame measures under `josh board:ear` (joshuafolkken/kit#9627), promoted from the fitters'
// scratch: a buzzing, crackling or noisy cue's AM depth, pulse period, per-band kurtosis and crackle
// rate ([check](theme-sound-check.md) → "Lessons from ear reviews" 4 and 13).

interface Pulse {
	period_ms: number
	// The energy's autocorrelation at that lag, 1 for a strict pulse train.
	strength: number
}

interface BandKurtosis {
	band: Band
	// 3 for Gaussian noise, higher for spiky (crackling) sound.
	kurtosis: number
}

interface Frames {
	am_depth: number
	pulse: Pulse
	kurtosis: Array<BandKurtosis>
	crackle_per_second: number
}

const { at, quantile, samples_of, band_passed } = run_board_sound_ear_fft
const ENVELOPE_MS = 1
const AM_LOW_SHARE = 0.05
const AM_HIGH_SHARE = 0.95
const PULSE_BIN_MS = 0.25
const PULSE_SHORTEST_MS = 2
const PULSE_LONGEST_MS = 50
const KURTOSIS_EDGES_HZ = '20 500 1000 2000 4000 8000 16000 22000'.split(' ').map(Number)
const SQUARE = 2
const FOURTH = 4
// A crackle is a frame past this many times the median of the frames either side of it.
const CRACKLE_OVER_MEDIAN = 3
const CRACKLE_SPAN = 10
const MS_PER_SECOND = 1000
const MEDIAN = 0.5

const KURTOSIS_BANDS: ReadonlyArray<Band> = KURTOSIS_EDGES_HZ.slice(1).map((high, index) => [
	at(KURTOSIS_EDGES_HZ, index),
	high,
])

function mean(values: ArrayLike<number>): number {
	let sum = 0

	for (let index = 0; index < values.length; index += 1) sum += at(values, index)

	return sum / Math.max(1, values.length)
}

// The mean of each frame `size` samples long's squares.
function mean_squares(samples: Samples, size: number): Array<number> {
	return Array.from({ length: Math.floor(samples.length / size) }, (_, frame) =>
		mean(samples.subarray(frame * size, (frame + 1) * size).map((value) => value ** SQUARE)),
	)
}

// The RMS level of each `ENVELOPE_MS` frame.
function envelope(samples: Samples): Array<number> {
	return mean_squares(samples, samples_of(ENVELOPE_MS)).map((power) => Math.sqrt(power))
}

// The envelope's depth of modulation, (p95 − p5) / (p95 + p5): 0 for a steady level.
function am_depth(levels: ReadonlyArray<number>): number {
	const high = quantile(levels, AM_HIGH_SHARE)
	const low = quantile(levels, AM_LOW_SHARE)

	return high + low === 0 ? 0 : (high - low) / (high + low)
}

// The mean-removed autocorrelation of `values` at `lag`, re that at no lag.
function correlation(values: ReadonlyArray<number>, lag: number): number {
	const centre = mean(values)
	const centred = values.map((value) => value - centre)
	const zero = centred.reduce((sum, value) => sum + value ** SQUARE, 0)
	const product = centred
		.slice(lag)
		.reduce((sum, value, index) => sum + value * at(centred, index), 0)

	return zero === 0 ? 0 : product / zero
}

// The energy's strongest repeat between `PULSE_SHORTEST_MS` and `PULSE_LONGEST_MS`.
function pulse(samples: Samples): Pulse {
	const energy = mean_squares(samples, samples_of(PULSE_BIN_MS))
	const first = Math.round(PULSE_SHORTEST_MS / PULSE_BIN_MS)
	const lags = Array.from(
		{ length: Math.round(PULSE_LONGEST_MS / PULSE_BIN_MS) - first + 1 },
		(_, index) => first + index,
	)
	const strengths = lags.map((lag) => correlation(energy, lag))
	const best = strengths.indexOf(Math.max(...strengths))

	return { period_ms: at(lags, best) * PULSE_BIN_MS, strength: at(strengths, best) }
}

// The fourth moment over the squared second, about the mean.
function kurtosis(values: Samples): number {
	const centre = mean(values)
	const second = mean(values.map((value) => (value - centre) ** SQUARE))
	const fourth = mean(values.map((value) => (value - centre) ** FOURTH))

	return second === 0 ? 0 : fourth / second ** SQUARE
}

function band_kurtosis(samples: Samples): Array<BandKurtosis> {
	return KURTOSIS_BANDS.map((band) => ({ band, kurtosis: kurtosis(band_passed(samples, band)) }))
}

function is_crackle(levels: ReadonlyArray<number>, frame: number): boolean {
	const around = [
		...levels.slice(Math.max(0, frame - CRACKLE_SPAN), frame),
		...levels.slice(frame + 1, frame + 1 + CRACKLE_SPAN),
	]

	return at(levels, frame) > CRACKLE_OVER_MEDIAN * quantile(around, MEDIAN)
}

// The envelope frames standing past `CRACKLE_OVER_MEDIAN` × their neighbours' median, per second.
function crackle_rate(levels: ReadonlyArray<number>): number {
	const crackles = levels.filter((_, frame) => is_crackle(levels, frame)).length
	const seconds = (levels.length * ENVELOPE_MS) / MS_PER_SECOND

	return seconds === 0 ? 0 : crackles / seconds
}

function frames(samples: Samples): Frames {
	const levels = envelope(samples)

	return {
		am_depth: am_depth(levels),
		pulse: pulse(samples),
		kurtosis: band_kurtosis(samples),
		crackle_per_second: crackle_rate(levels),
	}
}

const run_board_sound_ear_frames = {
	ENVELOPE_MS,
	envelope,
	am_depth,
	pulse,
	kurtosis,
	frames,
}

export { run_board_sound_ear_frames, type BandKurtosis, type Frames, type Pulse }
