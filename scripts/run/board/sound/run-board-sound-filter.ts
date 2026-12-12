import { run_board_sound_shape, type Samples } from './run-board-sound-shape'

// A band a sound is held to: a first-order high-pass at `low_hz` and low-pass at `high_hz`, and, where
// `comb_hz` is given, a comb — the sound added to itself one `1 / comb_hz` later — whose notches fall
// `comb_hz` apart; where `peak` is given, first a resonant band-pass (two poles) centred on its `hz`, as
// sharp as its `q`, for a band that falls away on both sides of its centre rather than holding flat
// between the edges; where `order` is given, its edges are Butterworth high- and low-passes of that
// (even) order in place of the first-order ones, for a band whose skirts must fall away fast (the codec
// sounds' noise, whose clips have nothing above their top band); where `glide` is given too, those edges
// stand at its ratio of `low_hz` and `high_hz`, ms by ms from the band's start (its last held on), for
// the noise of a sound played ever slower, which falls with its lines. For a noise burst whose original
// is not white (`run-board-sound-voice.ts` → `hiss`).

interface Band {
	low_hz: number
	high_hz: number
	comb_hz?: number
	peak?: { hz: number; q: number }
	order?: number
	glide?: ReadonlyArray<number>
}

// A two-pole section's coefficients, divided through by its output's own: `feed` the input's now, one
// and two samples back, `back` the output's one and two samples back.
interface Section {
	feed: readonly [number, number, number]
	back: readonly [number, number]
}

const { SAMPLE_RATE } = run_board_sound_shape
const RADIANS_PER_CYCLE = Math.PI + Math.PI
const TWO = 2
const MS_PER_SECOND = 1000

// The share of each new sample a first-order filter at `hz` takes.
function share_at(hz: number): number {
	const rc = 1 / (RADIANS_PER_CYCLE * hz)
	const step = 1 / SAMPLE_RATE

	return step / (rc + step)
}

function high_passed(samples: Samples, hz: number): Samples {
	const keep = 1 - share_at(hz)
	const out = new Float64Array(samples.length)

	for (let index = 1; index < samples.length; index += 1) {
		const change = (samples[index] ?? 0) - (samples[index - 1] ?? 0)

		out[index] = keep * ((out[index - 1] ?? 0) + change)
	}

	return out
}

function low_passed(samples: Samples, hz: number): Samples {
	const take = share_at(hz)
	const out = new Float64Array(samples.length)
	let last = 0

	for (const [index, value] of samples.entries()) {
		last += take * (value - last)
		out[index] = last
	}

	return out
}

function combed(samples: Samples, hz: number): Samples {
	const delay = Math.round(SAMPLE_RATE / hz)

	return samples.map((value, index) => value + (samples[index - delay] ?? 0))
}

function at(list: Samples, index: number): number {
	return list[index] ?? 0
}

// The two-pole band-pass of the audio filter cookbook, its peak at unity gain: each sample takes
// `gain` of the input two samples apart and feeds back the last two outputs.
function peaked(samples: Samples, peak: { hz: number; q: number }): Samples {
	const angle = (RADIANS_PER_CYCLE * peak.hz) / SAMPLE_RATE
	const alpha = Math.sin(angle) / (peak.q + peak.q)
	const gain = alpha / (1 + alpha)
	const back = {
		last: (Math.cos(angle) + Math.cos(angle)) / (1 + alpha),
		before: (1 - alpha) / (1 + alpha),
	}
	const out = new Float64Array(samples.length)

	for (let index = 0; index < samples.length; index += 1) {
		const input = at(samples, index) - at(samples, index - TWO)

		out[index] = gain * input + back.last * at(out, index - 1) - back.before * at(out, index - TWO)
	}

	return out
}

// A two-pole section's last two inputs and outputs, the newest first, 0 before the first sample.
interface SectionMemory {
	last_in: number
	before_in: number
	last_out: number
	before_out: number
}

// The section's output for the input `now`, its memory moved on by one sample.
function section_step(memory: SectionMemory, section: Section, now: number): number {
	const { feed, back } = section
	const input = feed[0] * now + feed[1] * memory.last_in + feed[TWO] * memory.before_in
	const value = input - back[0] * memory.last_out - back[1] * memory.before_out

	memory.before_in = memory.last_in
	memory.last_in = now
	memory.before_out = memory.last_out
	memory.last_out = value

	return value
}

// `samples` through one two-pole section, as a new array: `section_at` the section each sample takes.
// The last two inputs and outputs are held in a memory rather than read back from the arrays.
function sectioned(samples: Samples, section_at: (index: number) => Section): Samples {
	const out = new Float64Array(samples.length)
	const memory: SectionMemory = { last_in: 0, before_in: 0, last_out: 0, before_out: 0 }

	for (let index = 0; index < samples.length; index += 1) {
		out[index] = section_step(memory, section_at(index), at(samples, index))
	}

	return out
}

// The audio filter cookbook's two-pole low-pass (or high-pass) at `hz`, as sharp as `sharpness` (its q).
function edge(hz: number, sharpness: number, pass: 'low' | 'high'): Section {
	const angle = (RADIANS_PER_CYCLE * hz) / SAMPLE_RATE
	const cos = Math.cos(angle)
	const alpha = Math.sin(angle) / (sharpness + sharpness)
	const own = 1 + alpha
	const side = (pass === 'low' ? 1 - cos : 1 + cos) / TWO / own
	const middle = pass === 'low' ? side + side : -(side + side)

	return { feed: [side, middle, side], back: [(-TWO * cos) / own, (1 - alpha) / own] }
}

// The q of section `index` of a Butterworth filter of `order`, its poles spread evenly on the circle.
function butterworth_sharpness(index: number, order: number): number {
	return 1 / (TWO * Math.sin(((TWO * index + 1) * Math.PI) / (TWO * order)))
}

// The section of an edge at `hz` each sample takes: the one alone, or where `glide` is given, the one
// at its ratio of `hz` for the ms the sample falls in, made once per ms.
function edges_at(
	hz: number,
	sharpness: number,
	pass: 'low' | 'high',
	glide?: ReadonlyArray<number>,
): (index: number) => Section {
	const alone = edge(hz, sharpness, pass)

	if (glide === undefined) return () => alone

	const per_ms = glide.map((ratio) => edge(hz * ratio, sharpness, pass))

	return (index) =>
		per_ms[Math.floor((index * MS_PER_SECOND) / SAMPLE_RATE)] ?? per_ms.at(-1) ?? alone
}

// `samples` held to `band`'s edges at its Butterworth `order`: a section pair per two of the order.
function steeply(samples: Samples, band: Band, order: number): Samples {
	let out = samples

	for (let index = 0; index < order / TWO; index += 1) {
		const sharpness = butterworth_sharpness(index, order)
		const high = edges_at(band.low_hz, sharpness, 'high', band.glide)

		out = sectioned(sectioned(out, high), edges_at(band.high_hz, sharpness, 'low', band.glide))
	}

	return out
}

// `samples` held to `band`'s edges: at its `order` where given, else at first order.
function edged(samples: Samples, band: Band): Samples {
	if (band.order !== undefined) return steeply(samples, band, band.order)

	return low_passed(high_passed(samples, band.low_hz), band.high_hz)
}

// `samples` held to `band`, as a new array.
function banded(samples: Samples, band: Band): Samples {
	const shaped = band.peak === undefined ? samples : peaked(samples, band.peak)
	const passed = edged(shaped, band)

	return band.comb_hz === undefined ? passed : combed(passed, band.comb_hz)
}

const run_board_sound_filter = { banded, peaked }

export { run_board_sound_filter }
export type { Band }
