import { run_board_sound_click } from './run-board-sound-click'
import {
	run_board_sound_codec_console,
	type Adsr,
	type Grain,
	type Instrument,
	type Note,
} from './run-board-sound-codec-console'
import { run_board_sound_codec_spu_gauss } from './run-board-sound-codec-spu-gauss'
import { run_board_sound_flux_body, type Spectrum } from './run-board-sound-flux-body'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_trace, type Knot } from './run-board-sound-trace'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// The PS1's sound chip, the SPU, so a PS1 cue's data is the chip's own values (`run-board-sound-codec-
// console.ts` → the chip rule), after the psx-spx spec. A sample is ADPCM: blocks of 28 4-bit values,
// each block one of 5 prediction filters and a shift (0-12). A voice plays it at its 14-bit pitch
// register (0x1000 = 44 100 Hz, the chip's own rate, up to 0x4000), a counter whose top bits step the
// sample and whose 8 fraction bits pick the 4-point Gaussian interpolation's weights; past its last
// block it plays on from its loop block, the prediction carrying on across the jump, or falls silent.
// Its ADSR is the ms `Adsr`, or the volume knots the game writes. The chip's 44.1 kHz output is
// resampled once to the output rate. A voice may play the chip's one noise generator instead of its
// sample (`NoiseClock`). A chip note's sample may instead be stored as PCM, the coding step bypassed
// (`Coding`). A PS2 cue plays on the PS2's SPU2, the same voices clocked at 48 kHz (`SPU2_RATE`): its
// pitch register's 0x1000 is 48 000 Hz and its output needs no resampling. The reverb unit is a module
// of its own, run on a cue's mix (`run-board-sound-codec-spu-reverb.ts`). Not yet modelled: pitch
// modulation, sweep volume, the ADSR's register steps.

// An ADPCM block: its prediction filter (0-4), its shift (0-12) and its 28 values (-8 to 7).
interface Block {
	filter: number
	shift: number
	nibbles: ReadonlyArray<number>
}

// How a chip note's sample is stored: `adpcm` as a PS1 sample is, or `pcm`, its 16-bit values as they
// stand, the coding step bypassed: the same voice, read, interpolated and enveloped alike, without the
// coding's noise (for comparing by ear). No sound slot plays `pcm` now; it is kept on purpose (the user,
// 2026-12-10) as the basis of a later player's ADPCM noise ON/OFF option.
type Coding = 'adpcm' | 'pcm'

// A block of a sample: ADPCM, or its BLOCK_SAMPLES 16-bit values as they stand (`pcm`).
type SampleBlock = Block | ReadonlyArray<number>

// A voice on the chip: its sample's blocks, the block it loops from past the last (silent past the
// last where none) and its pitch register, held, or as the game writes it each ms (a glide); `rate`, the
// chip's clock (SPU_RATE, the PS1's, where none).
interface Voice {
	sample: ReadonlyArray<SampleBlock>
	loop?: number
	pitch: number | ReadonlyArray<number>
	rate?: number
}

// A console note (`run-board-sound-codec-console.ts`) on the chip: its instrument's harmonics (or its
// grain, for an instrument of grain alone, one-shot where `blocks` is 0) made one
// sample `blocks` long at the instrument's rate and looped whole, its speed written to the pitch
// register each ms. Each partial is rounded to whole cycles of the loop, so the loop joins without a
// click (a long loop moves a partial by under half the loop's rate); the coding error repeats with the
// loop, as a PS1 sample's does. The sample is the loop once, looping from its start, coded on from
// the state a first pass of the loop leaves (the encoder runs that pass and drops it), its first block
// of filter 0, which reads no history: the key-on and the jump back decode it alike, so the join adds
// no error (coded from silence, the join's error repeats with the loop as a buzz under 500 Hz) and the
// first pass plays as every later one. `top`, where given, low-passes the voice's output there (Hz), as
// the capture the cue is fitted on cuts it.
// `feedback`, where given, is the encoder's error feedback for the sample (`ERROR_FEEDBACK` otherwise),
// one share per earlier rounding error, the newest first: a sample tool's noise-shaping setting, a
// negative first share to shape the coding noise into the low band rather than the high. `rate`, where
// given, is the chip's clock (SPU2_RATE for a PS2 cue), SPU_RATE otherwise.
interface ChipNote {
	note: Note
	blocks: number
	noise?: NoiseClock
	top?: number
	feedback?: ReadonlyArray<number>
	rate?: number
}

// The noise generator's clock, shared by every voice playing noise (ATTR bits 13-10 and 9-8): its shift
// (0-15, low to high) and its step (4-7). A chip note with one plays the generator (its NON bit) under
// the note's envelope, its sample and pitch unused.
interface NoiseClock {
	shift: number
	step: number
}

// The generator's 16-bit level and its timer.
interface NoiseState {
	level: number
	timer: number
}

// A chip note's sample: its blocks, coded at SAMPLE_PEAK of full scale, the block it loops from (none
// for a one-shot) and the scale it was coded at against the instrument's levels.
interface Sampled {
	sample: Array<SampleBlock>
	loop?: number
	scale: number
}

// A filter's weights on the newest and the older value.
type Weights = readonly [newest: number, older: number]

// The two values a block's prediction reads, the newest first, as the chip's 16-bit integers.
interface History {
	old: number
	older: number
}

// The encoder's state: the decoder's history, the last values' rounding errors (the newest first) and
// the share of each fed back.
interface Coder extends History {
	fed: Array<number>
	feedback: ReadonlyArray<number>
}

// A filter × shift tried on a block: the block, its squared error and the state it leaves.
interface Try {
	block: Block
	error: number
	history: Coder
}

interface Reader {
	voice: Voice
	block: number
	at: number
	pcm: ReadonlyArray<number>
	history: History
	window: Array<number>
}

const { SAMPLE_RATE, loudest, silence_of } = run_board_sound_shape
const { adsr_knots, envelope_of } = run_board_sound_codec_console
const { GAUSS } = run_board_sound_codec_spu_gauss
const { at_peak, body } = run_board_sound_flux_body
const { last_at_or_before, level_from, pitch_at } = run_board_sound_trace
const { rest } = run_board_sound_voice
// A chip note's sample is coded at this share of full scale, under the 16-bit clip.
const SAMPLE_PEAK = 0.9
const TURN = Math.PI + Math.PI
const FULL_SPEED: ReadonlyArray<Knot> = [[0, 1]]
const SPU_RATE = 44_100
const SPU2_RATE = 48_000
const MS_PER_SECOND = 1000
const BLOCK_SAMPLES = 28
// The filters' weights on the newest and the older value, in 1/64, rounded half up (psx-spx "SPU ADPCM
// Pitch"), a row a filter.
const FILTER_ROWS: ReadonlyArray<string> = ['0 0', '60 0', '115 -52', '98 -55', '122 -60']
const FILTERS: ReadonlyArray<Weights> = FILTER_ROWS.map((row) => {
	const [newest = 0, older = 0] = row.split(' ').map(Number)

	return [newest, older]
})
const FILTER_SCALE = 64
const FILTER_ROUND = 32
const SHIFT_TOP = 12
// The share of a value's rounding error the encoder takes off the next value's aim.
const FEEDBACK_SHARE = 0.75
const ERROR_FEEDBACK: ReadonlyArray<number> = [FEEDBACK_SHARE]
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
// 2 to each power 0 to SHIFT_TOP, made once for the coder's shifts.
const POWERS: ReadonlyArray<number> = Array.from(
	{ length: SHIFT_TOP + 1 },
	(_, power) => TWICE ** power,
)
// A grain band's widest piece in Hz, and dB per decade of amplitude.
const GRAIN_SPLIT = 500
const DECIBELS = 20
const DECADE = 10
// A looped grain's lines under this level (-80 dB of a band at 0 dB) are left out.
const LINE_FLOOR = 1e-4
// Each tap's table entry from the fraction i, oldest first: 0xFF - i, 0x1FF - i, 0x100 + i, i.
const TAPS: ReadonlyArray<readonly [base: number, sign: number]> = [
	[GAUSS_SPAN - 1, -1],
	[TWICE * GAUSS_SPAN - 1, -1],
	[GAUSS_SPAN, 1],
	[0, 1],
]
// Each fraction's Gaussian table entries, tap by tap (TAPS), made once for `gaussian`; and the same at
// full scale 1 for `read_gain`.
const GAUSS_ROWS: ReadonlyArray<ReadonlyArray<number>> = Array.from(
	{ length: GAUSS_SPAN },
	(_, fraction) => TAPS.map(([base, sign]) => GAUSS[base + sign * fraction] ?? 0),
)
const FRACTION_WEIGHTS: ReadonlyArray<ReadonlyArray<number>> = GAUSS_ROWS.map((row) =>
	row.map((weight) => weight / FULL),
)
// The noise generator's timer reload before its shift, and the level's bits xor'ed into its parity.
const NOISE_RELOAD = 0x2_00_00
const NOISE_TAPS = '15 12 11 10'.split(' ').map(Number)
const WORD_MASK = 0xff_ff
// A noise voice's sample and pitch, unread.
const NOISE_VOICE: Voice = { sample: [], pitch: 0 }
const SILENT_BLOCK: ReadonlyArray<number> = Array.from({ length: BLOCK_SAMPLES }, () => 0)
const CHOICES = FILTERS.flatMap((_, filter) =>
	Array.from({ length: SHIFT_TOP + 1 }, (__, shift) => ({ filter, shift })),
)
// The choices of filter 0, which predicts nothing.
const UNPREDICTED = CHOICES.filter(({ filter }) => filter === 0)
// The resampler: a windowed sinc (Blackman) over RESAMPLE_TAPS input samples a side, cut at the chip's
// half rate.
const RESAMPLE_TAPS = 16
// From this position on (in input samples), its offset from every sample it reads is exact in a double:
// the position's last bit is no finer than the offset's (under RESAMPLE_TAPS + 1) needs.
const WEIGHED_FROM = TWICE * RESAMPLE_TAPS
// A voice's own low-pass (`ChipNote` → `top`): a windowed sinc this many output samples a side, its
// edge about 1 kHz wide.
const LOW_PASS_TAPS = 128
const BLACKMAN_FLAT = 0.42
const BLACKMAN_FIRST = 0.5
const BLACKMAN_SECOND = 0.08
// Each chip note's samples at the output rate by its coding, made once per process (`chip_samples`).
const CHIP_SAMPLES = new WeakMap<ChipNote, Map<Coding, Samples>>()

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
	return word(nibble * (POWERS[SHIFT_TOP - shift] ?? 0) + prediction)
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

// What the encoder's state feeds back: each rounding error kept at its share.
function fed_back(coder: Coder): number {
	let sum = 0

	for (let index = 0; index < coder.feedback.length; index += 1) {
		sum += (coder.feedback[index] ?? 0) * (coder.fed[index] ?? 0)
	}

	return sum
}

// The rounding error `error` as the newest the state feeds back, the oldest past its shares dropped.
function fed_in(coder: Coder, error: number): void {
	const { fed } = coder

	fed.unshift(error)
	fed.length = coder.feedback.length
}

// `target` (a chip integer) coded as the next nibble of `choice` onto `nibbles`, on from the state, which
// it moves on: the nearest nibble to what the prediction leaves of its aim; its squared error.
function coded_into(
	nibbles: Array<number>,
	history: Coder,
	choice: Omit<Block, 'nibbles'>,
	target: number,
): number {
	const aim = target - fed_back(history)
	const prediction = predicted(history, choice.filter)
	const scaled = ((aim - prediction) * (POWERS[choice.shift] ?? 0)) / PITCH_UNIT
	const nibble = Math.max(NIBBLE_LOW, Math.min(NIBBLE_HIGH, Math.round(scaled)))
	const value = value_of(nibble, choice.shift, prediction)

	fed_in(history, value - aim)
	pushed(history, value)
	nibbles.push(nibble)

	return (value - aim) ** TWICE
}

// `pcm` (the chip's integers) as a block of `choice` encoded on from the state: each value the nearest
// nibble to what the prediction leaves of its aim, the prediction run on the decoded values. The aim is
// the target less the state's feedback shares of the last values' rounding errors, so the error the
// sample carries is shaped by 1 - feedback₁·z⁻¹ - feedback₂·z⁻² …: at ERROR_FEEDBACK out of the low
// band, into the high band; at a negative share the other way. The squared error only grows, so the
// try stops once it reaches `bound`, a choice it can then never beat: its error is no less than `bound`.
function tried(
	pcm: ReadonlyArray<number>,
	choice: Omit<Block, 'nibbles'>,
	from: Coder,
	bound: number,
): Try {
	const history = { ...from, fed: [...from.fed] }
	const nibbles: Array<number> = []
	let error = 0

	for (let at = 0; at < pcm.length && error < bound; at += 1) {
		error += coded_into(nibbles, history, choice, pcm[at] ?? 0)
	}

	return { block: { ...choice, nibbles }, error, history }
}

// `pcm` as a block: every filter × shift of `choices` tried, the least squared error kept (brute
// force, as a PS1 sample tool picks; the error left is the grain the sample carries). A try is cut off
// once its error reaches the best so far, which it could then never beat.
function encode_block(
	pcm: ReadonlyArray<number>,
	history: Coder,
	choices: ReadonlyArray<Omit<Block, 'nibbles'>> = CHOICES,
): Block {
	let best = tried(pcm, { filter: 0, shift: 0 }, history, Infinity)

	for (const choice of choices) {
		const next = tried(pcm, choice, history, best.error)

		if (next.error < best.error) best = next
	}

	Object.assign(history, best.history)

	return best.block
}

// `samples` (full scale 1, at the chip's rate) as the chip's 16-bit values in blocks of BLOCK_SAMPLES,
// the last padded with silence.
function pcm_blocks(samples: Samples): Array<Array<number>> {
	const pcm = Array.from(samples, (value) => word(Math.round(value * FULL)))
	const count = Math.ceil(pcm.length / BLOCK_SAMPLES)

	return Array.from({ length: count }, (_, index) => {
		const start = index * BLOCK_SAMPLES

		return Array.from({ length: BLOCK_SAMPLES }, (__, at) => pcm[start + at] ?? 0)
	})
}

// `samples` (full scale 1, at the chip's rate) as ADPCM blocks, the last padded with silence, the
// encoder feeding back `feedback` of each rounding error.
function encode(samples: Samples, feedback = ERROR_FEEDBACK): Array<Block> {
	const history = { old: 0, older: 0, fed: [], feedback }

	return pcm_blocks(samples).map((block) => encode_block(block, history))
}

// `loop` (full scale 1, at the chip's rate, whole blocks) as ADPCM blocks coded on from the state a
// first pass of it leaves, that pass dropped, the encoder feeding back `feedback` of each rounding
// error. Its first block is of filter 0, which reads no history, so the key-on's silence and the jump
// back's history decode it alike and every pass plays as the encoder coded it.
function encode_loop(loop: Samples, feedback = ERROR_FEEDBACK): Array<Block> {
	const history: Coder = { old: 0, older: 0, fed: [], feedback }
	const blocks = pcm_blocks(loop)

	for (const block of blocks) encode_block(block, history)

	return blocks.map((block, index) =>
		encode_block(block, history, index === 0 ? UNPREDICTED : CHOICES),
	)
}

// `samples` as a sample's blocks under `coding`, ADPCM fed back at `feedback` where given.
function coded(
	samples: Samples,
	coding: Coding,
	feedback?: ReadonlyArray<number>,
): Array<SampleBlock> {
	return coding === 'adpcm' ? encode(samples, feedback) : pcm_blocks(samples)
}

// A sample block's values: an ADPCM block decoded on from the history, a PCM block as it stands.
function values_of(block: SampleBlock, history: History): ReadonlyArray<number> {
	return 'nibbles' in block ? decode_block(block, history) : block
}

// The block after `index`: the next, the loop block past the last, or none (past the end) without one.
function block_after(voice: Voice, index: number): number {
	return index + 1 < voice.sample.length ? index + 1 : (voice.loop ?? voice.sample.length)
}

// The reader's next decoded value, its next block decoded where the last is used up.
function next_value(reader: Reader): number {
	if (reader.at >= reader.pcm.length) {
		const block = reader.voice.sample[reader.block]

		reader.pcm = block === undefined ? SILENT_BLOCK : values_of(block, reader.history)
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
	const row = GAUSS_ROWS[fraction] ?? []
	let sum = 0

	for (let tap = 0; tap < TAPS.length; tap += 1) {
		sum += Math.floor(((row[tap] ?? 0) * (window[tap] ?? 0)) / FULL)
	}

	return sum
}

// A partial `turn` radians per sample at each tap of the Gaussian read: its cosine and its sine there.
interface TapAngles {
	cosines: ReadonlyArray<number>
	sines: ReadonlyArray<number>
}

// The Gaussian read's gain at one fraction, its tap `weights` (FRACTION_WEIGHTS), on a partial at `angles`.
function fraction_gain(angles: TapAngles, weights: ReadonlyArray<number>): number {
	let real = 0
	let imaginary = 0

	for (let tap = 0; tap < TAPS.length; tap += 1) {
		const weight = weights[tap] ?? 0

		real += weight * (angles.cosines[tap] ?? 0)
		imaginary += weight * (angles.sines[tap] ?? 0)
	}

	return Math.hypot(real, imaginary)
}

// The Gaussian read's gain on a partial `turn` radians per sample, over all its fractions (a glide
// reads at every one): near half the rate it dulls the partial several-fold. The partial's cosine and
// sine at each tap are the same at every fraction, so they are taken once.
function read_gain(turn: number): number {
	const angles = {
		cosines: TAPS.map((_, tap) => Math.cos(turn * tap)),
		sines: TAPS.map((_, tap) => Math.sin(turn * tap)),
	}
	let sum = 0

	for (const weights of FRACTION_WEIGHTS) sum += fraction_gain(angles, weights)

	return sum / GAUSS_SPAN
}

// The clock of the chip a voice or a chip note plays on: its own rate, else the PS1's.
function clock_rate(owner: { rate?: number }): number {
	return owner.rate ?? SPU_RATE
}

// The voice's pitch register at chip sample `index`: the held value, or the one written for that ms (the
// last past the end).
function register_at(voice: Voice, index: number): number {
	const { pitch } = voice

	if (typeof pitch === 'number') return Math.min(pitch, PITCH_TOP)
	const ms = Math.floor((index * MS_PER_SECOND) / clock_rate(voice))

	return Math.min(pitch[Math.min(ms, pitch.length - 1)] ?? 0, PITCH_TOP)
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
	const out = silence_of(count)
	let counter = 0

	advanced(reader)

	for (let index = 0; index < count; index += 1) {
		out[index] = gaussian(reader.window, Math.floor(counter / FRACTION_UNIT) % GAUSS_SPAN) / FULL
		counter += register_at(voice, index)
		for (; counter >= PITCH_UNIT; counter -= PITCH_UNIT) advanced(reader)
	}

	return out
}

// The rate a pitch register plays its sample at.
function hz_of(pitch: number): number {
	return (Math.min(pitch, PITCH_TOP) * SPU_RATE) / PITCH_UNIT
}

// The sinc at `offset` (in its zero crossings) under a Blackman window `span` of them a side.
function windowed_sinc(offset: number, span: number): number {
	if (offset === 0) return 1
	const turn = (Math.PI * offset) / span
	const window =
		BLACKMAN_FLAT + BLACKMAN_FIRST * Math.cos(turn) + BLACKMAN_SECOND * Math.cos(TWICE * turn)

	return (window * Math.sin(Math.PI * offset)) / (Math.PI * offset)
}

// The resampler's kernel at `offset` input samples from the centre.
function kernel(offset: number): number {
	return windowed_sinc(offset, RESAMPLE_TAPS)
}

// `taps` laid over `input` centred on sample `at`, summed in tap order. A tap over no sample adds a
// zero, which leaves the sum (never -0) as it was, so only the taps over samples are read.
function convolved(input: Samples, taps: ReadonlyArray<number>, at: number): number {
	const first = Math.max(0, LOW_PASS_TAPS - at)
	const last = Math.min(taps.length, input.length - at + LOW_PASS_TAPS)
	let sum = 0

	for (let index = first; index < last; index += 1) {
		sum += (taps[index] ?? 0) * (input[at + index - LOW_PASS_TAPS] ?? 0)
	}

	return sum
}

// `input` (at the output rate) low-passed at `top` Hz: a windowed sinc LOW_PASS_TAPS samples a side.
function low_passed(input: Samples, top: number): Samples {
	const cut = (TWICE * top) / SAMPLE_RATE
	const taps = Array.from(
		{ length: TWICE * LOW_PASS_TAPS + 1 },
		(_, index) => cut * windowed_sinc(cut * (index - LOW_PASS_TAPS), cut * LOW_PASS_TAPS),
	)

	return input.map(function filtered(_, at): number {
		return convolved(input, taps, at)
	})
}

// The kernel's weights at `position` (in input samples), one per input sample read, the oldest first:
// the kernel at `position` less each sample's index, `position`'s whole part less RESAMPLE_TAPS - 1 up to
// its whole part plus RESAMPLE_TAPS.
function weights_at(position: number): Samples {
	const first = Math.floor(position) - RESAMPLE_TAPS + 1

	return Float64Array.from({ length: TWICE * RESAMPLE_TAPS }, (_, tap) =>
		kernel(position - (first + tap)),
	)
}

// The kernel's weights at `position`, made once per fraction into `weights`. From WEIGHED_FROM on, a
// position's offset from each sample it reads (`position` - index) is exact in a double, so it equals the
// offset of any other position with the same fraction bit for bit, and one fraction's weights serve them all.
function weights_of(weights: Map<number, Samples>, position: number): Samples {
	if (position < WEIGHED_FROM) return weights_at(position)
	const fraction = position - Math.floor(position)
	const known = weights.get(fraction) ?? weights_at(position)

	weights.set(fraction, known)

	return known
}

// `input` at `position` (in its samples) by the windowed sinc, its weights from `weights`.
function interpolated(input: Samples, position: number, weights: Map<number, Samples>): number {
	const first = Math.floor(position) - RESAMPLE_TAPS + 1
	const row = weights_of(weights, position)
	let sum = 0

	for (let tap = 0; tap < row.length; tap += 1) sum += (input[first + tap] ?? 0) * (row[tap] ?? 0)

	return sum
}

// `input` read every `step` of its samples by the windowed sinc.
function stepped(input: Samples, step: number): Samples {
	const out = silence_of(Math.round(input.length / step))
	const weights = new Map<number, Samples>()

	for (let index = 0; index < out.length; index += 1) {
		out[index] = interpolated(input, index * step, weights)
	}

	return out
}

// The chip's output (at its `rate`, the PS1's 44.1 kHz by default) at the output rate: the one
// resampling step, none where the chip runs at the output rate.
function resampled(chip: Samples, rate = SPU_RATE): Samples {
	if (rate === SAMPLE_RATE) return chip

	return stepped(chip, rate / SAMPLE_RATE)
}

// `input` (at the output rate) at `rate`, a lower one: low-passed at `rate`'s half first, so nothing
// over it folds back, then read every step of the two rates' ratio (the reverb's step down,
// `run-board-sound-codec-spu-reverb.ts`).
function downsampled(input: Samples, rate: number): Samples {
	return stepped(low_passed(input, rate / TWICE), SAMPLE_RATE / rate)
}

// The bit the generator shifts in: its level's bits 15, 12, 11 and 10 xor'ed, xor 1.
function parity(level: number): number {
	/* eslint-disable no-bitwise -- the chip's noise generator is a bit register */
	return NOISE_TAPS.reduce((bit, tap) => bit ^ ((level >> tap) & 1), 1)
}

// One 44.1 kHz cycle of the generator: its timer less the step, and where that passes zero the level
// shifted left with the parity bit in and the timer reloaded (twice where once leaves it under zero).
function cycled(state: NoiseState, clock: NoiseClock): void {
	const reload = NOISE_RELOAD >> clock.shift

	state.timer -= clock.step
	if (state.timer >= 0) return
	state.level = (state.level * TWICE + parity(state.level)) & WORD_MASK
	state.timer += reload
	if (state.timer < 0) state.timer += reload
	/* eslint-enable no-bitwise */
}

// `count` values of the noise generator at the chip's rate, its level read signed, full scale 1
// (psx-spx "SPU Noise Generator").
function noise(clock: NoiseClock, count: number): Samples {
	const state = { level: 0, timer: 0 }
	const out = silence_of(count)

	for (let index = 0; index < count; index += 1) {
		cycled(state, clock)
		out[index] = (state.level >= FULL ? state.level - TWICE * FULL : state.level) / FULL
	}

	return out
}

// The chip's `count` samples of the voice: its sample read, or the noise generator.
function voiced(voice: Voice, count: number, clock?: NoiseClock): Samples {
	return clock === undefined ? read(voice, count) : noise(clock, count)
}

// The voice (or the noise generator, given its clock) keyed on under its volume knots (full scale 1) to
// their last, at the output rate. The knot at or before each sample is carried on from the last
// sample's (as `run-board-sound-flux-body.ts` → `shaped` does), the samples running forward in time.
function played(voice: Voice, knots: ReadonlyArray<Knot>, clock?: NoiseClock): Samples {
	const ms = knots.at(-1)?.[0] ?? 0
	const rate = clock_rate(voice)
	const chip = voiced(voice, Math.round((ms * rate) / MS_PER_SECOND), clock)
	let last = -1

	for (let index = 0; index < chip.length; index += 1) {
		const at = (index * MS_PER_SECOND) / rate

		last = last_at_or_before(knots, at, last)
		chip[index] = (chip[index] ?? 0) * level_from(knots, last, at)
	}

	return resampled(chip, rate)
}

// The voice keyed on for `length` ms under its ADSR, through its release, at the output rate.
function render(voice: Voice, adsr: Adsr, length: number): Samples {
	return played(voice, adsr_knots(adsr, length))
}

// A harmonic's level: held, or the first of its knots (a looped sample holds one timbre).
function level_of(level: number | ReadonlyArray<Knot>): number {
	return typeof level === 'number' ? level : (level[0]?.[1] ?? 0)
}

// The instrument's harmonics over `count` samples at its rate, each rounded to whole cycles of them,
// each at its Schroeder phase (the k-th of n at π·k²/n): started together, lines a few Hz apart
// beat into one spike per loop, which a recorded sample's lines never do. A pulse instrument's
// harmonics start in cosine phase instead, swept by its `pulse` share of the Schroeder phase: one
// click a period, its buzz, spread that share of the period from its lowest harmonic to its highest.
function phase_of(index: number, count: number, pulse: number | undefined): number {
	if (pulse === undefined) return (Math.PI * index * index) / count

	return Math.PI / TWICE + (pulse * Math.PI * index * index) / count
}

function looped_pcm(instrument: Instrument, count: number): Samples {
	const rate = instrument.rate ?? SPU_RATE
	const { harmonics, pulse } = instrument
	const lines = harmonics.map(function line([multiple, level], index): [number, number, number] {
		const turn = (TURN * Math.round((multiple * instrument.pitch * count) / rate)) / count
		const phase = phase_of(index, harmonics.length, pulse)

		return [turn, level_of(level) / read_gain(turn), phase]
	})

	return Float64Array.from({ length: count }, function at(_, index): number {
		return lines.reduce(
			(sum, [step, level, phase]) => sum + level * Math.sin(step * index + phase),
			0,
		)
	})
}

// The ms of a grain note's sample its envelope reads through at its fastest speed, one more for the
// Gaussian read's window.
function grain_ms(note: Note): number {
	const fastest = Math.max(...(note.speed ?? FULL_SPEED).map(([, speed]) => speed))

	return (envelope_of(note).at(-1)?.[0] ?? 0) * fastest + 1
}

// `spectrum`'s bands cut into GRAIN_SPLIT Hz pieces, each raised by what the Gaussian read takes off its
// centre in a sample at `rate` read at the native speed, so the noise reads back at the bands' levels
// (as `looped_pcm` raises each partial).
function read_emphasized(spectrum: Spectrum, rate: number): Spectrum {
	return spectrum.flatMap(function pieces([low, high, level]): Spectrum {
		const count = Math.ceil((high - low) / GRAIN_SPLIT)
		const width = (high - low) / count

		return Array.from({ length: count }, function piece(_, index): Spectrum[number] {
			const from = low + index * width
			const loss = Math.log10(read_gain((TURN * (from + width / TWICE)) / rate))

			return [from, from + width, level - DECIBELS * loss]
		})
	})
}

// The loop `pcm` at SAMPLE_PEAK under `coding`, looping from its start (ADPCM coded as `encode_loop`
// codes it, fed back at `feedback` where given), its scale against `pcm`'s levels.
function looped_of(pcm: Samples, coding: Coding, feedback?: ReadonlyArray<number>): Sampled {
	const scale = SAMPLE_PEAK / Math.max(...pcm.map((value) => Math.abs(value)))
	const loop = pcm.map((value) => value * scale)
	const sample = coding === 'adpcm' ? encode_loop(loop, feedback) : pcm_blocks(loop)

	return { sample, loop: 0, scale }
}

// A band's gain at `hz` under its edges, a Butterworth high-pass at `low` and low-pass at `high`, each
// of `order` (`run-board-sound-filter.ts` → `Band.order`).
function edge_gain(hz: number, [low, high]: readonly [number, number], order: number): number {
	const high_pass = 1 + (low / hz) ** (TWICE * order)
	const low_pass = 1 + (hz / high) ** (TWICE * order)

	return 1 / Math.sqrt(high_pass * low_pass)
}

// `spectrum`'s level at `hz`: its bands' powers added, each at its level in dB under its edges at
// `order` (a band's resonant peak not read).
function spectrum_level(spectrum: Spectrum, hz: number, order: number): number {
	const power = spectrum.reduce(
		(sum, [low, high, level]) =>
			sum + (DECADE ** (level / DECIBELS) * edge_gain(hz, [low, high], order)) ** TWICE,
		0,
	)

	return Math.sqrt(power)
}

// A line of a looped grain: its turn per sample, its level and its phase.
type Line = readonly [turn: number, level: number, phase: number]

// A looped grain's lines over `count` samples at `rate`: one on each whole number of cycles of the count
// under half the rate, at the grain's spectrum's level there (its edges at the grain's order, first
// order where none), raised by what the Gaussian read takes off it (as `looped_pcm` raises each
// partial), at a phase drawn from the grain's seed; the lines under LINE_FLOOR left out.
function grain_lines(grain: Grain, rate: number, count: number): Array<Line> {
	const random = run_board_sound_click.seeded(grain.seed)
	const order = grain.order ?? 1
	const lines = Array.from({ length: Math.ceil(count / TWICE) - 1 }, function line(_, index): Line {
		const cycles = index + 1

		return [
			(TURN * cycles) / count,
			spectrum_level(grain.spectrum, (cycles * rate) / count, order),
			TURN * random(),
		]
	})

	return lines
		.filter(([, level]) => level > LINE_FLOOR)
		.map(([turn, level, phase]) => [turn, level / read_gain(turn), phase])
}

// `count` samples of `lines` added: periodic over the count, as each line makes whole cycles of it.
function lines_sum(lines: ReadonlyArray<Line>, count: number): Samples {
	const out = silence_of(count)

	for (const [turn, level, phase] of lines) {
		for (let index = 0; index < count; index += 1) {
			out[index] = (out[index] ?? 0) + level * Math.sin(turn * index + phase)
		}
	}

	return out
}

// A looped grain note's sample: the grain's noise `blocks` long at the instrument's rate, periodic over
// them by construction (`grain_lines`), so the loop joins with no click; its loudest at the grain's
// level, looped whole (`looped_of`). The note's envelope carries its decay.
function grain_looped(chip: ChipNote, grain: Grain, coding: Coding): Sampled {
	const count = chip.blocks * BLOCK_SAMPLES
	const lines = grain_lines(grain, chip.note.instrument.rate ?? SPU_RATE, count)

	return looped_of(at_peak(lines_sum(lines, count), grain.level), coding, chip.feedback)
}

// A grain note's sample (an instrument of grain alone, `run-board-sound-codec-console.ts` → `Grain`):
// looped where the chip note has `blocks` (`grain_looped`); else the grain's bands as noise at the
// output rate, as long as the note reads, taken to the instrument's rate (the bands kept under its half
// rate, as a PS1 sample tool's low-pass would) and coded one-shot at SAMPLE_PEAK under `coding` with
// the chip note's error feedback (ERROR_FEEDBACK where it names none), so the
// noise never repeats on a loop; the scale carries the grain's level against the note's envelope, as
// the console's grain does.
function grain_sampled(chip: ChipNote, grain: Grain, coding: Coding): Sampled {
	if (chip.blocks > 0) return grain_looped(chip, grain, coding)
	const rate = chip.note.instrument.rate ?? SPU_RATE
	const held: ReadonlyArray<Knot> = [
		[0, 1],
		[grain_ms(chip.note), 1],
	]
	const noise_pcm = body(read_emphasized(grain.spectrum, rate), held, grain.seed, grain)
	const step = SAMPLE_RATE / rate

	return {
		sample: coded(at_peak(stepped(noise_pcm, step), SAMPLE_PEAK), coding, chip.feedback),
		scale: SAMPLE_PEAK / grain.level,
	}
}

// A wave note's sample: the instrument's computed wave (at its native rate) coded one-shot at
// SAMPLE_PEAK under `coding` with the chip note's error feedback, as a PS1 sample tool stores a voice;
// the scale carries the wave's own level against the note's envelope.
function wave_sampled(chip: ChipNote, wave: () => Samples, coding: Coding): Sampled {
	const pcm = wave()
	const top = loudest(pcm)

	return {
		sample: coded(at_peak(pcm, SAMPLE_PEAK), coding, chip.feedback),
		scale: top === 0 ? 1 : SAMPLE_PEAK / top,
	}
}

// The chip note's looped sample at SAMPLE_PEAK under `coding`: the loop once, looping from its start
// (`looped_of`); a grain note's noise sample (`grain_sampled`); a wave note's one-shot sample
// (`wave_sampled`).
function sampled(chip: ChipNote, coding: Coding): Sampled {
	const { grain, harmonics, wave } = chip.note.instrument

	if (wave !== undefined) return wave_sampled(chip, wave, coding)
	if (grain !== undefined && harmonics.length === 0) return grain_sampled(chip, grain, coding)
	const pcm = looped_pcm(chip.note.instrument, chip.blocks * BLOCK_SAMPLES)

	return looped_of(pcm, coding, chip.feedback)
}

// The note's pitch register for each of its `ms` on a chip clocked at `rate`: its speed at its
// instrument's rate.
function registers_of(note: Note, ms: number, rate: number): Array<number> {
	const speed = note.speed ?? FULL_SPEED
	const unit = (PITCH_UNIT * (note.instrument.rate ?? rate)) / rate

	return Array.from({ length: ms }, (_, at) => Math.round(pitch_at(speed, at) * unit))
}

// A chip note at the output rate: its sample, stored under `coding`, looped whole under the note's
// envelope, which carries the level the sample was scaled from; or the noise generator at full scale
// under the envelope; on the chip clocked at the note's rate.
function chip_played(chip: ChipNote, coding: Coding): Samples {
	const rate = clock_rate(chip)

	if (chip.noise !== undefined) {
		return played({ ...NOISE_VOICE, rate }, envelope_of(chip.note), chip.noise)
	}

	const { sample, loop, scale } = sampled(chip, coding)
	const knots = envelope_of(chip.note).map(([ms, level]): Knot => [ms, level / scale])
	const pitch = registers_of(chip.note, Math.ceil(knots.at(-1)?.[0] ?? 0), rate)

	return played({ sample, pitch, rate, ...(loop !== undefined && { loop }) }, knots)
}

// A chip note at the output rate, its sample stored under `coding`, low-passed at its `top` where it
// has one.
function chip_rendered(chip: ChipNote, coding: Coding): Samples {
	const out = chip_played(chip, coding)

	return chip.top === undefined ? out : low_passed(out, chip.top)
}

// A chip note at the output rate (`chip_rendered`), made once per process for each chip note and coding:
// the sound sets share chip notes (`run-board-sound-codec-instruments.ts` → `CHIPS`), and a cue
// and the parts that place it play the same ones. The samples are shared, so they are read-only.
function chip_samples(chip: ChipNote, coding: Coding): Samples {
	const known = CHIP_SAMPLES.get(chip) ?? new Map<Coding, Samples>()
	const samples = known.get(coding) ?? chip_rendered(chip, coding)

	known.set(coding, samples)
	CHIP_SAMPLES.set(chip, known)

	return samples
}

// Chip notes as a sound, their samples stored under `coding`, a layer each from its `at`, its loudest
// sample at `peak`.
function notes_sound(chips: ReadonlyArray<ChipNote>, peak: number, coding: Coding): Sound {
	return {
		peak,
		layers: chips.map((chip) => [
			rest(chip.note.at ?? 0),
			{ samples: (): Samples => chip_samples(chip, coding) },
		]),
	}
}

const run_board_sound_codec_spu = {
	BLOCK_SAMPLES,
	SPU2_RATE,
	SPU_RATE,
	chip_samples,
	decode,
	downsampled,
	encode,
	hz_of,
	level_of,
	notes_sound,
	read,
	render,
	resampled,
}

export { run_board_sound_codec_spu }
export type { Block, ChipNote, Coding, Voice }
