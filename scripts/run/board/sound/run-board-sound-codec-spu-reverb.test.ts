import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_spu_reverb } from './run-board-sound-codec-spu-reverb'
import { run_board_sound_shape } from './run-board-sound-shape'

// The SPU's reverb unit: the dry kept as it is, the room added after it, ringing on for its tail.

const { REVERB_RATE, STUDIO_LARGE, wet_of, with_reverb } = run_board_sound_codec_spu_reverb
const { SAMPLE_RATE } = run_board_sound_shape
const MS_PER_SECOND = 1000
const TAIL_MS = 200
const DEPTH = 0.2
const CLICK_MS = 5

// A click at the output rate: CLICK_MS of full scale, then silence.
function click(rate: number): Float64Array {
	const out = new Float64Array(rate / (MS_PER_SECOND / CLICK_MS))

	out.fill(1)

	return out
}

function energy(samples: ArrayLike<number>, from: number): number {
	let sum = 0

	for (let index = from; index < samples.length; index += 1) sum += (samples[index] ?? 0) ** 2

	return sum
}

describe('run_board_sound_codec_spu_reverb', () => {
	it('rings on for its tail after the input ends', () => {
		const input = click(REVERB_RATE)
		const tail = (TAIL_MS * REVERB_RATE) / MS_PER_SECOND
		const wet = wet_of(input, STUDIO_LARGE, tail)

		expect(wet).toHaveLength(input.length + tail)
		expect(energy(wet, input.length)).toBeGreaterThan(0)
	})

	it('adds nothing at depth 0 but the tail’s silence', () => {
		const dry = click(SAMPLE_RATE)
		const out = with_reverb(dry, STUDIO_LARGE, 0, TAIL_MS)

		expect(out.slice(0, dry.length)).toStrictEqual(dry)
		expect(energy(out, dry.length)).toBe(0)
	})

	it('lasts the dry and its tail at the output rate, the room heard after the dry', () => {
		const dry = click(SAMPLE_RATE)
		const out = with_reverb(dry, STUDIO_LARGE, DEPTH, TAIL_MS)

		const tail = (TAIL_MS * SAMPLE_RATE) / MS_PER_SECOND

		expect(out.length).toBeGreaterThanOrEqual(dry.length + tail - 2)
		expect(energy(out, dry.length)).toBeGreaterThan(0)
	})
})
