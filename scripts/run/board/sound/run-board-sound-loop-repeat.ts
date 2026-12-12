import { run_board_sound_shape, type Samples } from './run-board-sound-shape'

// Yardsticks for fitting a looped sample on its clip, computed on a band of the clip already cut out
// (`run-board-sound-filter.ts`). `repeat`: how far the sound at a moment repeats one loop later — the
// best correlation of a window with a window a lag later, read `stretch` faster (a glide plays the
// loop ever slower), over a span of lags and stretches round the expected one, coarse then fine; a
// looped sample alone repeats near 1, a room or a second voice a little apart lowers it. `tail`: the
// levels after a sound's end against the stretch before it, and the decay time their slope gives.

// Where to look for the next loop: the lags (ms) and the stretch expected there (a share, negative
// where the glide falls).
interface Search {
	from_ms: number
	to_ms: number
	stretch: number
}

// One correlation tried: its lag (samples), its stretch and its value.
interface Fit {
	lag: number
	stretch: number
	value: number
}

// A grid of lags and stretches round a centre: each `span` either side, in `step`s.
interface Grid {
	centre: Fit
	lag_span: number
	lag_step: number
	stretch_span: number
	stretch_step: number
}

const { SAMPLE_RATE } = run_board_sound_shape
const MS_PER_SECOND = 1000
const SAMPLES_PER_MS = SAMPLE_RATE / MS_PER_SECOND
// The window compared, and the coarse and fine search steps (samples, then stretch shares).
const WINDOW_MS = 10
const WINDOW = WINDOW_MS * SAMPLES_PER_MS
const COARSE_LAG = 2
const FINE_LAG = 0.25
const COARSE_STRETCH = 0.002
const FINE_STRETCH = 0.0002
const STRETCH_SPAN = 0.012
const TINY = 1e-30
const DECIBELS = 10
// The tail's reference stretch before the end and its level windows.
const BEFORE_MS = 100
const LEVEL_MS = 10
const DECAY_DECIBELS = -60

// `samples` read between samples, on the line between the two either side.
function read(samples: Samples, at: number): number {
	const index = Math.floor(at)
	const share = at - index

	return (samples[index] ?? 0) * (1 - share) + (samples[index + 1] ?? 0) * share
}

// The correlation of the window from `start` with the one `lag` later, read `stretch` faster.
function correlation(samples: Samples, start: number, lag: number, stretch: number): number {
	const sums = { cross: 0, own: 0, other: 0 }

	for (let offset = 0; offset < WINDOW; offset += 1) {
		const own = samples[start + offset] ?? 0
		const other = read(samples, start + lag + offset * (1 + stretch))

		sums.cross += own * other
		sums.own += own * own
		sums.other += other * other
	}

	return sums.cross / Math.sqrt(sums.own * sums.other + TINY)
}

// The values a span from `centre - span` to `centre + span` in `step`s takes.
function steps(centre: number, span: number, step: number): Array<number> {
	const count = Math.round((span + span) / step)

	return Array.from({ length: count + 1 }, (_, index) => centre - span + index * step)
}

// The best correlation over `grid` from `start`.
function best_on(samples: Samples, start: number, grid: Grid): Fit {
	const { centre } = grid
	const fits = steps(centre.lag, grid.lag_span, grid.lag_step).flatMap((lag) =>
		steps(centre.stretch, grid.stretch_span, grid.stretch_step).map((stretch) => ({
			lag,
			stretch,
			value: correlation(samples, start, lag, stretch),
		})),
	)

	let best = centre

	for (const fit of fits) if (fit.value > best.value) best = fit

	return best
}

// How far the sound at sample `start` repeats one loop later, as `search` expects it.
function repeat(samples: Samples, start: number, search: Search): number {
	const low = search.from_ms * SAMPLES_PER_MS
	const high = search.to_ms * SAMPLES_PER_MS
	const half = (high - low) / (1 + 1)
	const coarse = best_on(samples, start, {
		centre: { lag: low + half, stretch: search.stretch, value: -1 },
		lag_span: half,
		lag_step: COARSE_LAG,
		stretch_span: STRETCH_SPAN,
		stretch_step: COARSE_STRETCH,
	})

	return best_on(samples, start, {
		centre: coarse,
		lag_span: COARSE_LAG,
		lag_step: FINE_LAG,
		stretch_span: COARSE_STRETCH,
		stretch_step: FINE_STRETCH,
	}).value
}

// The level (dB) of `samples` over `count` samples from `start`.
function level(samples: Samples, start: number, count: number): number {
	let energy = 0

	for (let index = start; index < start + count; index += 1) {
		const value = samples[index] ?? 0

		energy += value * value
	}

	return DECIBELS * Math.log10(energy / count + TINY)
}

// The levels (dB) of the LEVEL_MS windows ending each of `after_ms` past sample `end`, against the
// BEFORE_MS before it.
function tail(samples: Samples, end: number, after_ms: ReadonlyArray<number>): Array<number> {
	const reference = level(samples, end - BEFORE_MS * SAMPLES_PER_MS, BEFORE_MS * SAMPLES_PER_MS)
	const window = LEVEL_MS * SAMPLES_PER_MS

	return after_ms.map(
		(ms) => level(samples, end + ms * SAMPLES_PER_MS - window, window) - reference,
	)
}

// The mean of `values`.
function mean(values: ReadonlyArray<number>): number {
	let sum = 0

	for (const value of values) sum += value

	return sum / values.length
}

// The decay time (s) to fall 60 dB at the least-squares slope of `levels` (dB) over `at_ms`.
function decay_time(at_ms: ReadonlyArray<number>, levels: ReadonlyArray<number>): number {
	const ms_mean = mean(at_ms)
	const level_mean = mean(levels)
	const sums = { cross: 0, spread: 0 }

	for (const [index, ms] of at_ms.entries()) {
		const from_mean = ms - ms_mean

		sums.cross += from_mean * ((levels[index] ?? 0) - level_mean)
		sums.spread += from_mean * from_mean
	}

	const { cross, spread } = sums

	return DECAY_DECIBELS / ((cross / spread) * MS_PER_SECOND)
}

const run_board_sound_loop_repeat = { repeat, tail, decay_time, level }

export { run_board_sound_loop_repeat }
export type { Search }
