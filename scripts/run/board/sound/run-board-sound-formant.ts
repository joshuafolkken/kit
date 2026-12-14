import { run_board_sound_click } from './run-board-sound-click'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_trace, type Knot } from './run-board-sound-trace'

// A spoken word computed from a source-filter model (after Klatt's parallel formant synthesiser): a
// glottal pulse train on a pitch track drives the vowel's resonances, a noise source drives the
// fricatives' and bursts' resonances, each resonance a two-pole band-pass whose centre moves along its
// knots, its output at its level knots; the branches added. Computed, never recorded.

// A resonance: its centre (Hz) moving by even ratios between knots, its bandwidth (Hz), its level
// knots (straight between knots; it sounds to the last).
interface Resonance {
	hz: ReadonlyArray<Knot>
	width: number
	level: ReadonlyArray<Knot>
}

// How hard the voice is pushed: the share of each period the glottis takes to close (shorter is a
// pressed, brighter voice), each period's random length and level change (jitter, shimmer: shares of
// the period and of its level, a living voice's unevenness), and the breath let through the glottis
// while it is open (aspiration, against the pulse).
interface Effort {
	close: number
	jitter: number
	shimmer: number
	breath: number
}

// A word: the rate it is rendered at, its glottal pitch (Hz) and voicing level knots, how hard the
// voice is pushed, the resonances the glottal source drives (formants) and those the noise drives
// (frication, bursts), and the noise's seed. It lasts to the last knot of its levels.
interface Utterance {
	rate: number
	pitch: ReadonlyArray<Knot>
	voicing: ReadonlyArray<Knot>
	effort: Effort
	formants: ReadonlyArray<Resonance>
	frication: ReadonlyArray<Resonance>
	seed: number
}

// The glottis's place in its period: the phase (0-1), the flow at the last sample, and this period's
// pitch and level factors (its jitter and shimmer).
interface Glottis {
	phase: number
	last: number
	pitch: number
	level: number
}

// A two-pole band-pass's state: its last two inputs and outputs.
interface Poles {
	x1: number
	x2: number
	y1: number
	y2: number
}

// A two-pole band-pass's coefficients: its input gain and its feedbacks from the last two outputs.
interface Band {
	gain: number
	first: number
	second: number
}

const { silence_of } = run_board_sound_shape
const { level_at, pitch_at } = run_board_sound_trace
const MS_PER_SECOND = 1000
const TURN = Math.PI + Math.PI
const TWICE = 2
// The glottal pulse (Rosenberg's): the glottis opening over OPEN of the period, closing over the
// effort's `close` after it, shut for the rest.
const OPEN = 0.4
// The glottal source's random draws (jitter, shimmer) and its breath noise: seeds offset from the
// word's, so each stream is its own.
const JITTER_SEED = 1
const BREATH_SEED = 2

// The glottal flow at `phase` (0-1 of the period): up as a half cosine, down as a quarter over `close`,
// then shut.
function flow(phase: number, close: number): number {
	if (phase < OPEN) return (1 - Math.cos((Math.PI * phase) / OPEN)) / TWICE
	if (phase < OPEN + close) return Math.cos((Math.PI * (phase - OPEN)) / (TWICE * close))

	return 0
}

function ms_of(index: number, rate: number): number {
	return (index * MS_PER_SECOND) / rate
}

// A factor `depth` either side of 1, drawn from `random`.
function wobble(random: () => number, depth: number): number {
	return 1 + depth * (random() * TWICE - 1)
}

// The glottis moved on by `step` of a period; on a new period, its jitter and shimmer drawn again.
function advance(glottis: Glottis, step: number, effort: Effort, random: () => number): void {
	glottis.phase += step * glottis.pitch
	if (glottis.phase < 1) return
	glottis.phase -= 1
	glottis.pitch = wobble(random, effort.jitter)
	glottis.level = wobble(random, effort.shimmer)
}

// `count` samples of white noise from `seed`, -1 to 1.
function noise(seed: number, count: number): Samples {
	const random = run_board_sound_click.seeded(seed)

	return silence_of(count).map(() => random() * TWICE - 1)
}

// One sample of the glottal source: the flow's slope (the lips radiating it) at this period's level,
// with `air` (the breath) let through as far as the glottis is open; the flow kept for the next.
function pulse_of(glottis: Glottis, air: number, effort: Effort): number {
	const now = flow(glottis.phase, effort.close)
	const pulse = (now - glottis.last) * glottis.level + air * now * effort.breath

	glottis.last = now

	return pulse
}

// The glottal source over `count` samples, each period near the pitch track's Hz, at the voicing's
// level.
function glottal(utterance: Utterance, count: number): Samples {
	const { effort, rate } = utterance
	const random = run_board_sound_click.seeded(utterance.seed + JITTER_SEED)
	const glottis: Glottis = { phase: 0, last: 0, pitch: 1, level: 1 }

	return noise(utterance.seed + BREATH_SEED, count).map((air, index) => {
		const ms = ms_of(index, rate)
		const pulse = pulse_of(glottis, air, effort) * level_at(utterance.voicing, ms)

		advance(glottis, pitch_at(utterance.pitch, ms) / rate, effort, random)

		return pulse
	})
}

// A band-pass at `hz`, `width` wide, at `rate` (the audio EQ cookbook's, its peak at 0 dB): its input
// gain and its two feedbacks, each divided by its leading coefficient.
function band_of(hz: number, width: number, rate: number): Band {
	const angle = (TURN * hz) / rate
	const alpha = (Math.sin(angle) * width) / (TWICE * hz)
	const scale = 1 + alpha

	return {
		gain: alpha / scale,
		first: (TWICE * Math.cos(angle)) / scale,
		second: (1 - alpha) / scale,
	}
}

// One sample of `band` on `input`, its state carried in `poles`.
function band_step(poles: Poles, input: number, band: Band): number {
	const output = band.gain * (input - poles.x2) + band.first * poles.y1 - band.second * poles.y2

	poles.x2 = poles.x1
	poles.x1 = input
	poles.y2 = poles.y1
	poles.y1 = output

	return output
}

// `input` through `resonance` at `rate`, at its level knots.
function resonated(input: Samples, resonance: Resonance, rate: number): Samples {
	const poles: Poles = { x1: 0, x2: 0, y1: 0, y2: 0 }

	return input.map((value, index) => {
		const ms = ms_of(index, rate)
		const band = band_of(pitch_at(resonance.hz, ms), resonance.width, rate)

		return band_step(poles, value, band) * level_at(resonance.level, ms)
	})
}

// `branch` added into `out`, sample by sample.
function mixed_in(out: Samples, branch: Samples): void {
	for (const [index, value] of out.entries()) out[index] = value + (branch[index] ?? 0)
}

// `resonances` each driven by `source` at `rate`, added into `out`.
function added(
	out: Samples,
	source: Samples,
	resonances: ReadonlyArray<Resonance>,
	rate: number,
): void {
	for (const resonance of resonances) {
		mixed_in(out, resonated(source, resonance, rate))
	}
}

// The ms the utterance lasts: its levels' last knot.
function length_ms(utterance: Utterance): number {
	const tracks = [utterance.voicing, ...utterance.frication.map(({ level }) => level)]

	return Math.max(...tracks.map((track) => track.at(-1)?.[0] ?? 0))
}

// The utterance at its rate, full scale its own: the voiced branch and the noise branch added.
function spoken(utterance: Utterance): Samples {
	const count = Math.round((length_ms(utterance) * utterance.rate) / MS_PER_SECOND)
	const out = silence_of(count)

	added(out, glottal(utterance, count), utterance.formants, utterance.rate)
	added(out, noise(utterance.seed, count), utterance.frication, utterance.rate)

	return out
}

const run_board_sound_formant = { length_ms, spoken }

export { run_board_sound_formant }
export type { Effort, Resonance, Utterance }
