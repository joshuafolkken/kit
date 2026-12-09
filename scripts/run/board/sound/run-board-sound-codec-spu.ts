import { run_board_sound_codec_console, type Adsr } from './run-board-sound-codec-console'
import { run_board_sound_codec_spu_gauss } from './run-board-sound-codec-spu-gauss'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_trace } from './run-board-sound-trace'
import type { Sound } from './run-board-sound-voice'

// The PS1's sound chip, the SPU, so a PS1 cue's data is the chip's own values (`run-board-sound-codec-
// console.ts` → the chip rule), after the psx-spx spec. A sample is ADPCM: blocks of 28 4-bit values,
// each block one of 5 prediction filters and a shift (0-12). A voice plays it at its 14-bit pitch
// register (0x1000 = 44 100 Hz, the chip's own rate, up to 0x4000), a counter whose top bits step the
// sample and whose 8 fraction bits pick the 4-point Gaussian interpolation's weights; past its last
// block it plays on from its loop block, the prediction carrying on across the jump, or falls silent.
// Its ADSR is the ms `Adsr`. The chip's 44.1 kHz output is resampled once to the output rate. Not yet
// modelled: reverb, noise, pitch modulation, sweep volume, the ADSR's register steps.

// An ADPCM block: its prediction filter (0-4), its shift (0-12) and its 28 values (-8 to 7).
interface Block {
	filter: number
	shift: number
	nibbles: ReadonlyArray<number>
}

// A voice on the chip: its sample's blocks, the block it loops from past the last (silent past the
// last where none) and its pitch register.
interface Voice {
	sample: ReadonlyArray<Block>
	loop?: number
	pitch: number
}

// The two values a block's prediction reads, the newest first, as the chip's 16-bit integers.
interface History {
	old: number
	older: number
}

// A filter × shift tried on a block: the block, its squared error and the history it leaves.
interface Try {
	block: Block
	error: number
	history: History
}

interface Reader {
	voice: Voice
	block: number
	at: number
	pcm: ReadonlyArray<number>
	history: History
	window: Array<number>
}

const { SAMPLE_RATE, silence_of } = run_board_sound_shape
const { adsr_knots } = run_board_sound_codec_console
const { GAUSS } = run_board_sound_codec_spu_gauss
const { level_at } = run_board_sound_trace
const SPU_RATE = 44_100
const MS_PER_SECOND = 1000
const BLOCK_SAMPLES = 28
// The filters' weights on the newest and the older value, in 1/64, rounded half up (psx-spx "SPU ADPCM
// Pitch"), a row a filter.
const FILTER_ROWS: ReadonlyArray<string> = ['0 0', '60 0', '115 -52', '98 -55', '122 -60']
const FILTERS = FILTER_ROWS.map((row) => row.split(' ').map(Number))
const FILTER_SCALE = 64
const FILTER_ROUND = 32
const SHIFT_TOP = 12
const NIBBLE_LOW = -8
const NIBBLE_HIGH = 7
const WORD_LOW = -0x80_00
const WORD_HIGH = 0x7f_ff
const FULL = 0x80_00
const PITCH_UNIT = 0x10_00
const PITCH_TOP = 0x40_00
// The pitch counter's 4 low bits lie below the interpolation's 8-bit fraction.
const FRACTION_UNIT = 0x10
const GAUSS_SPAN = 0x1_00
const TWICE = 2
// Each tap's table entry from the fraction i, oldest first: 0xFF - i, 0x1FF - i, 0x100 + i, i.
const TAPS: ReadonlyArray<readonly [base: number, sign: number]> = [
	[GAUSS_SPAN - 1, -1],
	[TWICE * GAUSS_SPAN - 1, -1],
	[GAUSS_SPAN, 1],
	[0, 1],
]
const SILENT_BLOCK: ReadonlyArray<number> = Array.from({ length: BLOCK_SAMPLES }, () => 0)
const CHOICES = FILTERS.flatMap((_, filter) =>
	Array.from({ length: SHIFT_TOP + 1 }, (__, shift) => ({ filter, shift })),
)
// The resampler: a windowed sinc (Blackman) over RESAMPLE_TAPS input samples a side, cut at the chip's
// half rate.
const RESAMPLE_STEP = SPU_RATE / SAMPLE_RATE
const RESAMPLE_TAPS = 16
const BLACKMAN_FLAT = 0.42
const BLACKMAN_FIRST = 0.5
const BLACKMAN_SECOND = 0.08

function word(value: number): number {
	return Math.max(WORD_LOW, Math.min(WORD_HIGH, value))
}

// The filter's prediction from the history.
function predicted(history: History, filter: number): number {
	const [newest, older] = FILTERS[filter] ?? [0, 0]

	return Math.floor((history.old * newest + history.older * older + FILTER_ROUND) / FILTER_SCALE)
}

// A nibble's value under the shift on the prediction, as the chip decodes it.
function value_of(nibble: number, shift: number, prediction: number): number {
	return word(nibble * TWICE ** (SHIFT_TOP - shift) + prediction)
}

function pushed(history: History, value: number): void {
	history.older = history.old
	history.old = value
}

// A block decoded on from the history.
function decode_block(block: Block, history: History): Array<number> {
	return block.nibbles.map((nibble) => {
		const value = value_of(nibble, block.shift, predicted(history, block.filter))

		pushed(history, value)

		return value
	})
}

// The sample's blocks decoded once through, full scale 1.
function decode(sample: ReadonlyArray<Block>): Samples {
	const history = { old: 0, older: 0 }

	return Float64Array.from(
		sample.flatMap((block) => decode_block(block, history)),
		(value) => value / FULL,
	)
}

// `pcm` (the chip's integers) as a block of `choice` encoded on from the history: each value the
// nearest nibble to what the prediction leaves, the prediction run on the decoded values.
function tried(pcm: ReadonlyArray<number>, choice: Omit<Block, 'nibbles'>, from: History): Try {
	const history = { ...from }
	let error = 0
	const nibbles = pcm.map((target) => {
		const prediction = predicted(history, choice.filter)
		const scaled = ((target - prediction) * TWICE ** choice.shift) / PITCH_UNIT
		const nibble = Math.max(NIBBLE_LOW, Math.min(NIBBLE_HIGH, Math.round(scaled)))
		const value = value_of(nibble, choice.shift, prediction)

		error += (target - value) ** TWICE
		pushed(history, value)

		return nibble
	})

	return { block: { ...choice, nibbles }, error, history }
}

// `pcm` as a block: every filter × shift tried, the least squared error kept (brute force, as a PS1
// sample tool picks; the error left is the grain the sample carries).
function encode_block(pcm: ReadonlyArray<number>, history: History): Block {
	let best = tried(pcm, { filter: 0, shift: 0 }, history)

	for (const choice of CHOICES) {
		const next = tried(pcm, choice, history)

		if (next.error < best.error) best = next
	}

	Object.assign(history, best.history)

	return best.block
}

// `samples` (full scale 1, at the chip's rate) as ADPCM blocks, the last padded with silence.
function encode(samples: Samples): Array<Block> {
	const pcm = Array.from(samples, (value) => word(Math.round(value * FULL)))
	const history = { old: 0, older: 0 }
	const count = Math.ceil(pcm.length / BLOCK_SAMPLES)

	return Array.from({ length: count }, (_, index) => {
		const start = index * BLOCK_SAMPLES
		const block = Array.from({ length: BLOCK_SAMPLES }, (__, at) => pcm[start + at] ?? 0)

		return encode_block(block, history)
	})
}

// The block after `index`: the next, the loop block past the last, or none (past the end) without one.
function block_after(voice: Voice, index: number): number {
	return index + 1 < voice.sample.length ? index + 1 : (voice.loop ?? voice.sample.length)
}

// The reader's next decoded value, its next block decoded where the last is used up.
function next_value(reader: Reader): number {
	if (reader.at >= reader.pcm.length) {
		const block = reader.voice.sample[reader.block]

		reader.pcm = block === undefined ? SILENT_BLOCK : decode_block(block, reader.history)
		reader.at = 0
		reader.block = block_after(reader.voice, reader.block)
	}

	reader.at += 1

	return reader.pcm[reader.at - 1] ?? 0
}

function advanced(reader: Reader): void {
	reader.window.shift()
	reader.window.push(next_value(reader))
}

// The Gaussian read of the 4-value window, oldest first, at the 8-bit `fraction`.
function gaussian(window: ReadonlyArray<number>, fraction: number): number {
	let sum = 0

	for (const [tap, [base, sign]] of TAPS.entries()) {
		const weight = GAUSS[base + sign * fraction] ?? 0

		sum += Math.floor((weight * (window[tap] ?? 0)) / FULL)
	}

	return sum
}

// `count` samples of the voice at the chip's rate, full scale 1: the pitch counter stepped by the
// register each sample, a value read in for each 0x1000 it passes.
function read(voice: Voice, count: number): Samples {
	const reader: Reader = {
		voice,
		block: 0,
		at: 0,
		pcm: [],
		history: { old: 0, older: 0 },
		window: [0, 0, 0, 0],
	}
	const step = Math.min(voice.pitch, PITCH_TOP)
	const out = silence_of(count)
	let counter = 0

	advanced(reader)

	for (let index = 0; index < count; index += 1) {
		out[index] = gaussian(reader.window, Math.floor(counter / FRACTION_UNIT) % GAUSS_SPAN) / FULL
		counter += step
		for (; counter >= PITCH_UNIT; counter -= PITCH_UNIT) advanced(reader)
	}

	return out
}

// The rate a pitch register plays its sample at.
function hz_of(pitch: number): number {
	return (Math.min(pitch, PITCH_TOP) * SPU_RATE) / PITCH_UNIT
}

// The Blackman-windowed sinc at `offset` input samples from the centre.
function kernel(offset: number): number {
	if (offset === 0) return 1
	const turn = (Math.PI * offset) / RESAMPLE_TAPS
	const window =
		BLACKMAN_FLAT + BLACKMAN_FIRST * Math.cos(turn) + BLACKMAN_SECOND * Math.cos(TWICE * turn)

	return (window * Math.sin(Math.PI * offset)) / (Math.PI * offset)
}

// `input` at `position` (in its samples) by the windowed sinc.
function interpolated(input: Samples, position: number): number {
	const base = Math.floor(position)
	let sum = 0

	for (let index = base - RESAMPLE_TAPS + 1; index <= base + RESAMPLE_TAPS; index += 1) {
		sum += (input[index] ?? 0) * kernel(position - index)
	}

	return sum
}

// The chip's output (at its 44.1 kHz) at the output rate: the one resampling step.
function resampled(chip: Samples): Samples {
	const out = silence_of(Math.round(chip.length / RESAMPLE_STEP))

	for (let index = 0; index < out.length; index += 1) {
		out[index] = interpolated(chip, index * RESAMPLE_STEP)
	}

	return out
}

// The voice keyed on for `length` ms under its ADSR, through its release, at the output rate.
function render(voice: Voice, adsr: Adsr, length: number): Samples {
	const knots = adsr_knots(adsr, length)
	const ms = knots.at(-1)?.[0] ?? 0
	const chip = read(voice, Math.round((ms * SPU_RATE) / MS_PER_SECOND))

	for (let index = 0; index < chip.length; index += 1) {
		chip[index] = (chip[index] ?? 0) * level_at(knots, (index * MS_PER_SECOND) / SPU_RATE)
	}

	return resampled(chip)
}

// The voice keyed on for `length` ms under its ADSR as a sound, its loudest sample at `peak`.
function sound_of(voice: Voice, adsr: Adsr, length: number, peak: number): Sound {
	return { peak, layers: [[{ samples: (): Samples => render(voice, adsr, length) }]] }
}

const run_board_sound_codec_spu = {
	BLOCK_SAMPLES,
	SPU_RATE,
	decode,
	encode,
	hz_of,
	read,
	render,
	resampled,
	sound_of,
}

export { run_board_sound_codec_spu }
export type { Block, Voice }
