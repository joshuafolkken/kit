import { describe, expect, it } from 'vitest'
import { run_board_sound_loop_repeat } from './run-board-sound-loop-repeat'
import { run_board_sound_shape } from './run-board-sound-shape'

// The loop-fitting yardsticks: a looped sample repeats near 1, noise does not; a tail's levels and the
// decay time their slope gives.

const { decay_time, level, repeat, tail } = run_board_sound_loop_repeat
const { SAMPLE_RATE } = run_board_sound_shape
const SAMPLES_PER_MS = SAMPLE_RATE / 1000
const LOOP_MS = 20
const CLIP_MS = 200
const NEAR_ONE = 0.99
const SEARCH = { from_ms: LOOP_MS - 2, to_ms: LOOP_MS + 2, stretch: 0 }

// A loop of `period_ms` repeated over the clip: a tone with a harmonic, so a lag off the loop misses.
function looped(period_ms: number): Float64Array {
	const period = period_ms * SAMPLES_PER_MS

	return Float64Array.from({ length: CLIP_MS * SAMPLES_PER_MS }, (_, index) => {
		const phase = (2 * Math.PI * index) / period

		return Math.sin(phase) + Math.sin(3 * phase) / 2
	})
}

// Seeded noise, the same every run.
function noise(): Float64Array {
	let state = 1

	return Float64Array.from({ length: CLIP_MS * SAMPLES_PER_MS }, () => {
		state = (state * 16_807) % 2_147_483_647

		return state / 2_147_483_647 - 0.5
	})
}

describe('run_board_sound_loop_repeat repeat', () => {
	it('reads a looped sample as repeating near 1 one loop later', () => {
		expect(repeat(looped(LOOP_MS), 0, SEARCH)).toBeGreaterThan(NEAR_ONE)
	})

	it('reads noise as far from repeating', () => {
		expect(repeat(noise(), 0, SEARCH)).toBeLessThan(NEAR_ONE / 2)
	})
})

describe('run_board_sound_loop_repeat tail', () => {
	it('reads a full-scale sine at -3 dB', () => {
		const sine = Float64Array.from({ length: SAMPLE_RATE }, (_, index) => Math.sin(index))

		expect(level(sine, 0, sine.length)).toBeCloseTo(-3, 0)
	})

	it('reads silence after the end far under the stretch before it', () => {
		const clip = looped(LOOP_MS).fill(0, (CLIP_MS / 2) * SAMPLES_PER_MS)
		const [after] = tail(clip, (CLIP_MS / 2) * SAMPLES_PER_MS, [LOOP_MS])

		expect(after).toBeLessThan(-100)
	})

	it('gives the decay time a falling slope sets: 60 dB over a second', () => {
		expect(decay_time([0, 500, 1000], [0, -30, -60])).toBeCloseTo(1)
	})
})
