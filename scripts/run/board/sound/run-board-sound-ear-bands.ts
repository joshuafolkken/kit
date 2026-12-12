import { run_board_sound_ear_fft, type Band } from './run-board-sound-ear-fft'
import type { Samples } from './run-board-sound-shape'

// Band levels under `josh board:ear` (joshuafolkken/kit#9627): the Bark-band level map of a
// cue against its clip, one row per `MAP_STEP_MS`, and their difference ([check](theme-sound-check.md) → "Stop on audibility"),
// the long-window spectrum's lines over the held parts (combs), and the clip's top band per kHz
// ("Lessons from ear reviews" 1).

interface Cell {
	band: Band
	at_ms: number
	difference_db: number
}

interface BandSummary {
	band: Band
	// The largest difference by size, signed render − clip, and where it is.
	worst: Cell
	// Time past 2× the per-band JND (audible), and between 1× and 2× (borderline).
	audible_ms: number
	borderline_ms: number
}

interface Peak {
	hz: number
	// dB below the loudest bin of the searched band.
	below_top_db: number
}

interface TopBand {
	// Each kHz bin's level in dB re the loudest bin.
	levels_db: Array<number>
	// The highest kHz bin standing within `range_db` of the loudest, its upper edge in Hz.
	top_hz: number
}

const {
	power_spectrum,
	decibels,
	bin_of,
	hz_of,
	at,
	is_local_peak,
	band_power,
	vertex_offset,
	samples_of,
	SAMPLE_RATE,
} = run_board_sound_ear_fft
// The critical-band (Bark) edges in Hz, up to the board's half rate.
const BARK_EDGES_HZ = [
	'20 100 200 300 400 510 630 770 920 1080 1270 1480 1720 2000 2320 2700 3150 3700',
	'4400 5300 6400 7700 9500 12000 15500 20500',
]
	.join(' ')
	.split(' ')
	.map(Number)
const MAP_STEP_MS = 10
const MAP_FRAME = 2048
const HALF = 0.5
// [check](theme-sound-check.md) → "Stop on audibility": under −60 dB re peak is under the floor; a
// Bark band's JND is 3 dB, audible past 2× it.
const FLOOR_DB = -60
const BAND_JND_DB = 3
const AUDIBLE_MULTIPLE = 2
const LONG_FRAME = 16_384
const PEAK_LOW_HZ = 20
const PEAK_COUNT = 24
const TOP_FRAME = 4096
const KHZ = 1000

const BARK_BANDS: ReadonlyArray<Band> = BARK_EDGES_HZ.slice(1).map((high, index) => [
	at(BARK_EDGES_HZ, index),
	high,
])

// The Bark bands' levels in dB, one row per `MAP_STEP_MS`, each row a frame centred on its time.
function level_map(samples: Samples): Array<Array<number>> {
	const step = samples_of(MAP_STEP_MS)
	const rows = Math.ceil(samples.length / step)

	return Array.from({ length: rows }, (_, row) => {
		const power = power_spectrum(samples, row * step - MAP_FRAME * HALF, MAP_FRAME)

		return BARK_BANDS.map((band) => decibels(band_power(power, MAP_FRAME, band)))
	})
}

function map_peak(maps: ReadonlyArray<Array<Array<number>>>): number {
	return Math.max(...maps.flat().flat())
}

// One cell's render − clip difference, 0 where both sit under the floor re the maps' peak.
function cell_difference(
	clip_database: number,
	render_database: number,
	peak_database: number,
): number {
	if (Math.max(clip_database, render_database) < peak_database + FLOOR_DB) return 0

	return render_database - clip_database
}

// The cue's map less its clip's, cell by cell over the shorter of the two.
function map_difference(clip: Samples, render: Samples): Array<Array<number>> {
	const clip_map = level_map(clip)
	const render_map = level_map(render)
	const peak = map_peak([clip_map, render_map])
	const rows = Math.min(clip_map.length, render_map.length)

	return Array.from({ length: rows }, (_, row) =>
		BARK_BANDS.map((_band, column) =>
			cell_difference(at(clip_map[row] ?? [], column), at(render_map[row] ?? [], column), peak),
		),
	)
}

function worst_of(difference: ReadonlyArray<Array<number>>, column: number): Cell {
	const values = difference.map((row) => at(row, column))
	const sizes = values.map((value) => Math.abs(value))
	const row = sizes.indexOf(Math.max(...sizes))

	return {
		band: BARK_BANDS[column] ?? [0, 0],
		at_ms: row * MAP_STEP_MS,
		difference_db: at(values, row),
	}
}

function ms_within(values: ReadonlyArray<number>, low: number, high: number): number {
	return (
		values.filter((value) => Math.abs(value) > low && Math.abs(value) <= high).length * MAP_STEP_MS
	)
}

// Each Bark band's worst cell and the time it spends audible and borderline.
function band_summaries(difference: ReadonlyArray<Array<number>>): Array<BandSummary> {
	return BARK_BANDS.map((band, column) => {
		const values = difference.map((row) => at(row, column))

		return {
			band,
			worst: worst_of(difference, column),
			audible_ms: ms_within(values, AUDIBLE_MULTIPLE * BAND_JND_DB, Infinity),
			borderline_ms: ms_within(values, BAND_JND_DB, AUDIBLE_MULTIPLE * BAND_JND_DB),
		}
	})
}

// The mean power per bin over half-overlapping frames `size` long across all of `samples`.
function mean_power(samples: Samples, size: number): Float64Array {
	const hop = size * HALF
	const frames = Math.max(1, Math.ceil(samples.length / hop))
	const sum = new Float64Array(size * HALF)

	for (let frame = 0; frame < frames; frame += 1) {
		const power = power_spectrum(samples, frame * hop - hop, size)

		for (const [bin, value] of sum.entries()) sum[bin] = value + at(power, bin) / frames
	}

	return sum
}

// The long-window spectrum's lines within `range_db` of its loudest bin, the loudest first.
function long_peaks(samples: Samples, range_database: number): Array<Peak> {
	const levels = mean_power(samples, LONG_FRAME).map((power) => decibels(power))
	const first = bin_of(PEAK_LOW_HZ, LONG_FRAME)
	const top = Math.max(...levels.slice(first))
	const peaks: Array<Peak> = []

	for (let bin = first + 1; bin < levels.length - 1; bin += 1) {
		if (!is_local_peak(levels, bin) || at(levels, bin) < top - range_database) continue
		peaks.push({
			hz: hz_of(bin + vertex_offset(levels, bin), LONG_FRAME),
			below_top_db: at(levels, bin) - top,
		})
	}

	return peaks
		.toSorted((first_peak, second_peak) => second_peak.below_top_db - first_peak.below_top_db)
		.slice(0, PEAK_COUNT)
}

// The level of each 1 kHz bin re the loudest, and the highest bin within `range_db` of it.
function top_band(samples: Samples, range_database: number): TopBand {
	const power = mean_power(samples, TOP_FRAME)
	const bins = Math.floor((SAMPLE_RATE * HALF) / KHZ)
	const levels = Array.from({ length: bins }, (_, khz) =>
		decibels(band_power(power, TOP_FRAME, [khz * KHZ, (khz + 1) * KHZ])),
	)
	const loudest = Math.max(...levels)
	const relative = levels.map((level) => level - loudest)
	const top = relative.findLastIndex((level) => level >= -range_database)

	return { levels_db: relative, top_hz: (top + 1) * KHZ }
}

const run_board_sound_ear_bands = {
	map_difference,
	band_summaries,
	long_peaks,
	top_band,
}

export { run_board_sound_ear_bands, type BandSummary, type Peak, type TopBand }
