import { run_board_sound_shape, type Samples } from './run-board-sound-shape'

// The spectra under `josh board:ear` (joshuafolkken/kit#9627), promoted from the fitters' scratch
// `dsp.ts`: an in-place radix-2 FFT, its inverse, a Hann frame's power spectrum and a band-pass by
// spectrum, all on the board's rate (`run-board-sound-shape.ts` → `SAMPLE_RATE`).

interface Complex {
	re: Float64Array
	im: Float64Array
}

type Band = readonly [low_hz: number, high_hz: number]

const RADIX = 2
const TWO_PI = RADIX * Math.PI
const HALF = 0.5
const DECIBELS_PER_POWER_DECADE = 10
// Keeps the dB of an empty bin finite.
const TINY_POWER = 1e-20
const MS_PER_SECOND = 1000
const { SAMPLE_RATE } = run_board_sound_shape

// The value at `index`, 0 past either end.
function at(values: ArrayLike<number>, index: number): number {
	return values[index] ?? 0
}

// `index` with its lowest `bits` bits in reverse order.
function reversed(index: number, bits: number): number {
	let value = 0
	let rest = index

	for (let bit = 0; bit < bits; bit += 1) {
		value = value * RADIX + (rest % RADIX)
		rest = Math.floor(rest / RADIX)
	}

	return value
}

function swap(values: Float64Array, first: number, second: number): void {
	const held = at(values, first)

	values[first] = at(values, second)
	values[second] = held
}

function bit_reversed(spectrum: Complex): void {
	const size = spectrum.re.length
	const bits = Math.round(Math.log2(size))

	for (let index = 0; index < size; index += 1) {
		const other = Math.max(index, reversed(index, bits))

		swap(spectrum.re, index, other)
		swap(spectrum.im, index, other)
	}
}

// One butterfly of a stage `span` long, at `offset` into the block that starts at `start`.
function butterfly(spectrum: Complex, start: number, offset: number, span: number): void {
	const { re, im } = spectrum
	const angle = (-TWO_PI * offset) / span
	const top = start + offset
	const bottom = top + span / RADIX
	const turned_re = at(re, bottom) * Math.cos(angle) - at(im, bottom) * Math.sin(angle)
	const turned_im = at(re, bottom) * Math.sin(angle) + at(im, bottom) * Math.cos(angle)

	re[bottom] = at(re, top) - turned_re
	im[bottom] = at(im, top) - turned_im
	re[top] = at(re, top) + turned_re
	im[top] = at(im, top) + turned_im
}

function stage(spectrum: Complex, span: number): void {
	for (let start = 0; start < spectrum.re.length; start += span) {
		for (let offset = 0; offset < span / RADIX; offset += 1) {
			butterfly(spectrum, start, offset, span)
		}
	}
}

// The forward transform in place; the length is a power of two.
function fft(spectrum: Complex): void {
	bit_reversed(spectrum)
	for (let span = RADIX; span <= spectrum.re.length; span *= RADIX) stage(spectrum, span)
}

// The inverse transform in place, scaled so a forward and an inverse give back the input.
function inverse(spectrum: Complex): void {
	const size = spectrum.re.length

	spectrum.im = spectrum.im.map((value) => -value)
	fft(spectrum)
	spectrum.re = spectrum.re.map((value) => value / size)
	spectrum.im = spectrum.im.map((value) => -value / size)
}

function hann(index: number, size: number): number {
	return HALF - HALF * Math.cos((TWO_PI * index) / (size - 1))
}

function power_of(spectrum: Complex, bin: number): number {
	return at(spectrum.re, bin) ** RADIX + at(spectrum.im, bin) ** RADIX
}

// The power of each bin below half the rate of the windowed frame `size` long from sample `start`;
// samples past either end read as silence.
function power_spectrum(samples: Samples, start: number, size: number): Float64Array {
	const spectrum = { re: new Float64Array(size), im: new Float64Array(size) }

	for (let index = 0; index < size; index += 1) {
		spectrum.re[index] = at(samples, start + index) * hann(index, size)
	}

	fft(spectrum)

	return Float64Array.from({ length: size / RADIX }, (_, bin) => power_of(spectrum, bin))
}

function decibels(power: number): number {
	return DECIBELS_PER_POWER_DECADE * Math.log10(power + TINY_POWER)
}

function hz_of(bin: number, size: number): number {
	return (bin * SAMPLE_RATE) / size
}

function bin_of(hz: number, size: number): number {
	return Math.round((hz * size) / SAMPLE_RATE)
}

// The samples in `ms` at the board's rate, rounded.
function samples_of(ms: number): number {
	return Math.round((ms * SAMPLE_RATE) / MS_PER_SECOND)
}

// The value `share` of the way up `values` sorted, 0 for none.
function quantile(values: Iterable<number>, share: number): number {
	const sorted = [...values].toSorted((first, second) => first - second)

	return at(sorted, Math.min(sorted.length - 1, Math.floor(sorted.length * share)))
}

function is_local_peak(levels: ArrayLike<number>, bin: number): boolean {
	return at(levels, bin) > at(levels, bin - 1) && at(levels, bin) >= at(levels, bin + 1)
}

// The summed power of the bins in [low, high) Hz of `power`, a frame `size` long's spectrum.
function band_power(power: Float64Array, size: number, band: Band): number {
	const last = Math.min(power.length, bin_of(band[1], size))
	let sum = 0

	for (let bin = Math.max(0, bin_of(band[0], size)); bin < last; bin += 1) sum += at(power, bin)

	return sum
}

// The offset in bins, within ±0.5, of the parabola's vertex through the dB levels at `bin` and either
// side of it.
function vertex_offset(levels: ArrayLike<number>, bin: number): number {
	const before = at(levels, bin - 1)
	const after = at(levels, bin + 1)
	const curve = before - RADIX * at(levels, bin) + after

	return curve === 0 ? 0 : (HALF * (before - after)) / curve
}

function padded_size(length: number): number {
	return RADIX ** Math.ceil(Math.log2(Math.max(RADIX, length)))
}

function is_kept(bin: number, size: number, band: Band): boolean {
	const hz = hz_of(Math.min(bin, size - bin), size)

	return hz >= band[0] && hz < band[1]
}

// `samples` held to [low, high) Hz by zeroing the bins outside it in one transform of the whole.
function band_passed(samples: Samples, band: Band): Samples {
	const size = padded_size(samples.length)
	const spectrum = { re: new Float64Array(size), im: new Float64Array(size) }

	spectrum.re.set(samples)
	fft(spectrum)

	for (let bin = 0; bin < size; bin += 1) {
		const kept = is_kept(bin, size, band) ? 1 : 0

		spectrum.re[bin] = at(spectrum.re, bin) * kept
		spectrum.im[bin] = at(spectrum.im, bin) * kept
	}

	inverse(spectrum)

	return spectrum.re.slice(0, samples.length)
}

const run_board_sound_ear_fft = {
	at,
	fft,
	inverse,
	power_spectrum,
	decibels,
	hz_of,
	bin_of,
	samples_of,
	quantile,
	is_local_peak,
	band_power,
	vertex_offset,
	band_passed,
	SAMPLE_RATE,
}

export { run_board_sound_ear_fft, type Band, type Complex }
