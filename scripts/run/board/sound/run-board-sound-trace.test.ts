import { describe, expect, it } from 'vitest'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_skynet_fixture } from './run-board-sound-skynet-fixture'
import { run_board_sound_trace, type Knot, type Partial } from './run-board-sound-trace'

// A partial traced through a film sound's breakpoints: the level by even steps between knots, the
// pitch by even ratios, a family summed, a partial mirrored below a pitch. Computed in memory.

const { family, level_at, traced } = run_board_sound_trace
const { crossings, ms_of_sound, ms_in } = run_board_sound_skynet_fixture
const STEADY: ReadonlyArray<Knot> = [[0, 1000]]
const FULL: Partial = {
	ratio: 1,
	levels: [
		[0, 1],
		[100, 1],
	],
}

describe('run_board_sound_trace.level_at', () => {
	const knots: ReadonlyArray<Knot> = [
		[0, 0],
		[100, 1],
		[200, 0.5],
	]

	it('moves by even steps between two knots', () => {
		expect([level_at(knots, 50), level_at(knots, 150)]).toStrictEqual([0.5, 0.75])
	})

	it('holds the first knot before it and the last after it', () => {
		expect([level_at(knots, -10), level_at(knots, 300)]).toStrictEqual([0, 0.5])
	})

	it('holds a single knot throughout', () => {
		expect(level_at([[0, 3]], 40)).toBe(3)
	})
})

describe('run_board_sound_trace.traced', () => {
	it('lasts to its last level knot', () => {
		expect(ms_in(traced(STEADY, FULL).length)).toBe(100)
	})

	it('sounds at its ratio of the pitch track', () => {
		const octave = traced(STEADY, { ...FULL, ratio: 2 })

		expect(crossings(traced(STEADY, FULL), 0, 100)).toBeCloseTo(200, -1)
		expect(crossings(octave, 0, 100)).toBeCloseTo(400, -1)
	})

	it('moves its pitch by even ratios: a sweep from 1 to 4 kHz is at 2 kHz half way', () => {
		const sweep = traced(
			[
				[0, 1000],
				[100, 4000],
			],
			FULL,
		)
		// Cycles in the first half: 1 kHz × 0.1 s × (2 − 1) / ln 4, twice each.
		const expected = (2 * 100 * (2 - 1)) / Math.log(4)

		expect(Math.abs(crossings(sweep, 0, 50) - expected)).toBeLessThan(4)
	})

	it('mirrors its pitch below `mirror_hz` where given', () => {
		const mirrored = traced(STEADY, { ...FULL, mirror_hz: 3000 })

		expect(crossings(mirrored, 0, 100)).toBeCloseTo(400, -1)
	})
})

describe('run_board_sound_trace.traced along many knots', () => {
	const LEVELS: ReadonlyArray<Knot> = Array.from({ length: 21 }, (_, index) => [
		index * 5,
		index % 2,
	])

	// The steady 1 kHz sine at each sample, at the level its knots give there.
	function expected(length: number): Array<number> {
		const { SAMPLE_RATE } = run_board_sound_shape
		let phase = 0

		return Array.from({ length }, (_, index) => {
			phase = (phase + 1000 / SAMPLE_RATE) % 1

			return Math.sin(2 * Math.PI * phase) * level_at(LEVELS, (index * 1000) / SAMPLE_RATE)
		})
	}

	it('gives every sample the level its knots give there, walking them in order', () => {
		const out = traced(STEADY, { ratio: 1, levels: LEVELS })

		expect([...out]).toStrictEqual(expected(out.length))
	})
})

describe('run_board_sound_trace.family', () => {
	it('sums its partials on one pitch track, as long as the longest', () => {
		const short: Partial = {
			ratio: 2,
			levels: [
				[0, 0.5],
				[50, 0.5],
			],
		}
		const summed = family(STEADY, [FULL, short])
		const parts = [traced(STEADY, FULL), traced(STEADY, short)]

		expect(summed).toHaveLength(parts[0]?.length ?? 0)
		expect(
			summed.every((value, index) => {
				const each = parts.reduce((total, part) => total + (part[index] ?? 0), 0)

				return Math.abs(value - each) < 1e-12
			}),
		).toBe(true)
	})

	it('is the sound a segment of it renders', () => {
		const sound = { peak: 1, layers: [[{ samples: () => family(STEADY, [FULL]) }]] }

		expect(ms_of_sound(sound)).toBe(100)
		expect(run_board_sound_shape.loudest(family(STEADY, [FULL]))).toBeCloseTo(1, 2)
	})
})
