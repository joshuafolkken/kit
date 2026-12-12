import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_spu, type ChipNote, type Voice } from './run-board-sound-codec-spu'
import { run_board_sound_shape } from './run-board-sound-shape'

// The SPU model: the ADPCM round trip, the pitch register's rate, a looped and a one-shot read, a note
// rendered under its ADSR at the output rate, and a grain's sample looped or one-shot.

const { BLOCK_SAMPLES, SPU_RATE, chip_samples, decode, encode, hz_of, read, render } =
	run_board_sound_codec_spu
const { SAMPLE_RATE } = run_board_sound_shape
const TONE_HZ = 441
// 700 samples: 7 whole cycles of 441 Hz at 44.1 kHz in 25 whole blocks, so the loop is seamless.
const LOOP_SAMPLES = 700
const AMPLITUDE = 0.5
const NATIVE = 0x10_00
const ADSR = { attack: 10, decay: 40, sustain: 0.5, release: 80 }
const LENGTH = 100
const SAMPLES_PER_MS = SAMPLE_RATE / 1000

function sine(count: number): Float64Array {
	return Float64Array.from(
		{ length: count },
		(_, index) => AMPLITUDE * Math.sin((2 * Math.PI * TONE_HZ * index) / SPU_RATE),
	)
}

function rms(samples: Float64Array, from = 0, to = samples.length): number {
	let sum = 0

	for (let index = from; index < to; index += 1) sum += (samples[index] ?? 0) ** 2

	return Math.sqrt(sum / (to - from))
}

// The tone's pitch from its zero crossings over a second of samples.
function crossings_hz(samples: Float64Array): number {
	let count = 0

	for (let index = 1; index < samples.length; index += 1) {
		if ((samples[index - 1] ?? 0) < 0 !== (samples[index] ?? 0) < 0) count += 1
	}

	return count / 2
}

function looped(pitch: number): Voice {
	return { sample: encode(sine(LOOP_SAMPLES)), loop: 0, pitch }
}

// The tone a second of the looped sine plays at `pitch`.
function tone_hz(pitch: number): number {
	return crossings_hz(read(looped(pitch), SPU_RATE))
}

describe('run_board_sound_codec_spu encode and decode', () => {
	it('codes 28 samples a block, the last padded', () => {
		const blocks = encode(sine(BLOCK_SAMPLES + 1))

		expect(blocks).toHaveLength(2)
		expect(blocks.every((block) => block.nibbles.length === BLOCK_SAMPLES)).toBe(true)
	})

	it('round-trips a sine within the 4-bit coding error', () => {
		const source = sine(LOOP_SAMPLES * 4)
		const back = decode(encode(source))
		const error = Float64Array.from(source, (value, index) => (back[index] ?? 0) - value)

		expect(Math.max(...error.map((value) => Math.abs(value)))).toBeLessThan(0.01)
		expect(20 * Math.log10(rms(source) / rms(error))).toBeGreaterThan(50)
	})
})

describe('run_board_sound_codec_spu hz_of and read', () => {
	it('plays 0x1000 at 44.1 kHz, scales linearly and stops at 0x4000', () => {
		expect(hz_of(NATIVE)).toBe(SPU_RATE)
		expect(hz_of(NATIVE * 2)).toBe(SPU_RATE * 2)
		expect(hz_of(0x50_00)).toBe(SPU_RATE * 4)
	})

	it('reads a looped sample at the pitch register’s rate', () => {
		expect(tone_hz(NATIVE)).toBeCloseTo(TONE_HZ, -1)
		expect(tone_hz(NATIVE * 2)).toBeCloseTo(TONE_HZ * 2, -1)
		expect(tone_hz(NATIVE / 2)).toBeCloseTo(TONE_HZ / 2, -1)
	})

	it('falls silent past the last block of a one-shot sample', () => {
		const { sample, pitch } = looped(NATIVE)
		const out = read({ sample, pitch }, LOOP_SAMPLES * 2)

		expect(rms(out, 100, LOOP_SAMPLES)).toBeGreaterThan(0.3)
		expect(rms(out, LOOP_SAMPLES + 10)).toBe(0)
	})
})

describe('run_board_sound_codec_spu render', () => {
	it('lasts the note and its release at the output rate', () => {
		const out = render(looped(NATIVE), ADSR, LENGTH)

		expect(out).toHaveLength((LENGTH + ADSR.release) * SAMPLES_PER_MS)
	})

	it('holds the sustain level and releases to silence', () => {
		const out = render(looped(NATIVE), ADSR, LENGTH)
		const full = AMPLITUDE / Math.SQRT2
		const held = rms(out, 60 * SAMPLES_PER_MS, LENGTH * SAMPLES_PER_MS)

		expect(held / full).toBeCloseTo(ADSR.sustain, 1)
		expect(rms(out, out.length - SAMPLES_PER_MS)).toBeLessThan(0.001)
	})
})

// A grain chip note at the output rate, held at full for LENGTH ms: looped over `blocks`, one-shot at 0.
function grain_chip(blocks: number): ChipNote {
	return {
		note: {
			instrument: {
				rate: SAMPLE_RATE,
				pitch: 0,
				harmonics: [],
				grain: { spectrum: [[2000, 6000, 0]], level: AMPLITUDE, seed: 7 },
			},
			length: LENGTH,
			gain: 1,
			envelope: [
				[0, 1],
				[LENGTH, 1],
			],
		},
		blocks,
		rate: SAMPLE_RATE,
	}
}

describe('run_board_sound_codec_spu chip_samples, a grain', () => {
	const GRAIN_BLOCKS = 10
	const period = GRAIN_BLOCKS * BLOCK_SAMPLES

	// The largest step between the second loop's span and the third's.
	function drift(out: Float64Array): number {
		const span = out.subarray(period, period * 2)

		return Math.max(...span.map((value, index) => Math.abs(value - (out[index + period * 2] ?? 0))))
	}

	it('repeats a looped grain every loop and never a one-shot one', () => {
		const looped_out = chip_samples(grain_chip(GRAIN_BLOCKS), 'adpcm')
		const one_shot = chip_samples(grain_chip(0), 'adpcm')

		expect(rms(looped_out)).toBeGreaterThan(0)
		expect(drift(looped_out)).toBeLessThan(1e-9)
		expect(drift(one_shot)).toBeGreaterThan(AMPLITUDE / 10)
	})
})
