import { run_board_sound_ear_fft } from './run-board-sound-ear-fft'
import type { Samples } from './run-board-sound-shape'

// A voice's pitch under `josh board:ear pitch`: the fundamental per frame by the cumulative mean
// normalized difference (the YIN estimator), so a voice's f0 contour is read as a
// pitch and not as its strongest harmonic or formant, as `track` reads it (the ENDING's cries, the
// user's 2026-12-13 rebuild from the original's contours).

interface PitchPoint {
	at_ms: number
	// The fundamental in Hz, the best period's; 0 where the frame is silent.
	hz: number
	// How periodic the frame is, 1 less its difference minimum: 1 a pure period, 0 none; a voice
	// under music reads low, its `hz` still the voice's where the voice leads.
	clarity: number
}

const { SAMPLE_RATE, at, samples_of } = run_board_sound_ear_fft
// The voices read: a low male voice to a high shout or scream.
const LOW_HZ = 70
const HIGH_HZ = 1000
// A frame two periods of the lowest pitch long.
const FRAME_MS = 30
// The first dip under this is the period (YIN's absolute threshold).
const THRESHOLD = 0.2
// A frame quieter than this RMS is read as silence.
const SILENT_RMS = 1e-4
const TWICE = 2
const HALF = 0.5

// The squared difference of `samples` from `start` against itself `lag` later over `size` samples.
function difference(samples: Samples, start: number, size: number, lag: number): number {
	let sum = 0

	for (let index = start; index < start + size; index += 1) {
		sum += (at(samples, index) - at(samples, index + lag)) ** TWICE
	}

	return sum
}

// The cumulative mean normalized difference for each lag up to `longest`.
function normalized(samples: Samples, start: number, size: number, longest: number): Float64Array {
	const values = new Float64Array(longest + 1).fill(1)
	let running = 0

	for (let lag = 1; lag <= longest; lag += 1) {
		const value = difference(samples, start, size, lag)

		running += value
		values[lag] = running === 0 ? 1 : (value * lag) / running
	}

	return values
}

// The floor of the dip `lag` falls into.
function dip_floor(values: Float64Array, lag: number): number {
	let floor = lag

	while (floor + 1 < values.length && at(values, floor + 1) < at(values, floor)) floor += 1

	return floor
}

// The lowest of `values` from `shortest`.
function lowest_lag(values: Float64Array, shortest: number): number {
	let best = shortest

	for (let lag = shortest; lag < values.length; lag += 1) {
		best = at(values, lag) < at(values, best) ? lag : best
	}

	return best
}

// The first lag from `shortest` under `THRESHOLD`, walked down to its dip's floor; else the lowest.
function period_lag(values: Float64Array, shortest: number): number {
	const first = values.findIndex((value, lag) => lag >= shortest && value < THRESHOLD)

	return first === -1 ? lowest_lag(values, shortest) : dip_floor(values, first)
}

// `lag` refined by the parabola through it and its neighbours.
function refined(values: Float64Array, lag: number): number {
	const before = at(values, lag - 1)
	const after = at(values, lag + 1)
	const curve = before - TWICE * at(values, lag) + after

	return curve <= 0 || lag + 1 >= values.length ? lag : lag + (before - after) / (TWICE * curve)
}

function rms(samples: Samples, start: number, size: number): number {
	const slice = samples.subarray(Math.max(0, start), start + size)

	return Math.sqrt(slice.reduce((sum, value) => sum + value * value, 0) / Math.max(1, slice.length))
}

// The pitch of the frame starting `start` into `samples`.
function pitch_at(samples: Samples, start: number): Omit<PitchPoint, 'at_ms'> {
	const size = samples_of(FRAME_MS)
	const longest = Math.ceil(SAMPLE_RATE / LOW_HZ)

	if (start + size + longest > samples.length || rms(samples, start, size) < SILENT_RMS) {
		return { hz: 0, clarity: 0 }
	}

	const values = normalized(samples, start, size, longest)
	const lag = period_lag(values, Math.floor(SAMPLE_RATE / HIGH_HZ))
	const clarity = 1 - at(values, lag)

	return { hz: SAMPLE_RATE / refined(values, lag), clarity }
}

// The pitch every `every_ms` through `samples`, each frame centred on its time.
function pitch(samples: Samples, every_ms: number): Array<PitchPoint> {
	const count = Math.floor(samples.length / samples_of(every_ms))
	const half = samples_of(FRAME_MS) * HALF

	return Array.from({ length: count }, (_, index) => {
		const at_ms = index * every_ms

		return { at_ms, ...pitch_at(samples, Math.round(samples_of(at_ms) - half)) }
	})
}

const run_board_sound_ear_pitch = { pitch }

export { run_board_sound_ear_pitch, type PitchPoint }
