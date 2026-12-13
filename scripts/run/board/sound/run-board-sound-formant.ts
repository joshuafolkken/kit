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

// A word: the rate it is rendered at, its glottal pitch (Hz) and voicing level knots, the resonances
// the glottal pulse drives (formants) and those the noise drives (frication, bursts), and the noise's
// seed. It lasts to the last knot of its levels.
interface Utterance {
	rate: number
	pitch: ReadonlyArray<Knot>
	voicing: ReadonlyArray<Knot>
	formants: ReadonlyArray<Resonance>
	frication: ReadonlyArray<Resonance>
	seed: number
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
// The glottal pulse (Rosenberg's): the glottis opening over OPEN of the period, closing over CLOSE
// after it, shut for the rest.
const OPEN = 0.4
const CLOSE = 0.16

// The glottal flow at `phase` (0-1 of the period): up as a half cosine, down as a quarter, then shut.
function flow(phase: number): number {
	if (phase < OPEN) return (1 - Math.cos((Math.PI * phase) / OPEN)) / TWICE
	if (phase < OPEN + CLOSE) return Math.cos((Math.PI * (phase - OPEN)) / (TWICE * CLOSE))

	return 0
}

function ms_of(index: number, rate: number): number {
	return (index * MS_PER_SECOND) / rate
}

// The glottal source over `count` samples: the flow's slope (the lips radiating it), each period at the
// pitch track's Hz, at the voicing's level.
function glottal(utterance: Utterance, count: number): Samples {
	const out = silence_of(count)
	let phase = 0
	let last = 0

	for (let index = 0; index < count; index += 1) {
		const ms = ms_of(index, utterance.rate)
		const now = flow(phase)

		out[index] = (now - last) * level_at(utterance.voicing, ms)
		last = now
		phase = (phase + pitch_at(utterance.pitch, ms) / utterance.rate) % 1
	}

	return out
}

// `count` samples of white noise from `seed`, -1 to 1.
function noise(seed: number, count: number): Samples {
	const random = run_board_sound_click.seeded(seed)

	return silence_of(count).map(() => random() * TWICE - 1)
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

const run_board_sound_formant = { spoken }

export { run_board_sound_formant }
export type { Resonance, Utterance }
