import { describe, expect, it } from 'vitest'
import { board_bench_stats, type Stages } from './board-bench-stats'

const { kept, longest, median, percentile, timed } = board_bench_stats

describe('board_bench_stats.percentile', () => {
	const SAMPLES = [5, 1, 4, 2, 3, 10, 9, 8, 7, 6]

	it('takes the nearest-rank sample, in any order given', () => {
		expect([50, 95, 99, 100].map((percent) => percentile(SAMPLES, percent))).toStrictEqual([
			5, 10, 10, 10,
		])
		expect(percentile(SAMPLES, 10)).toBe(1)
	})

	it('reads the first sample at 0 and 0 where none was taken', () => {
		expect(percentile(SAMPLES, 0)).toBe(1)
		expect(percentile([], 95)).toBe(0)
	})
})

describe('board_bench_stats', () => {
	it('keeps one sample a stage per timed call and returns what the work returns', () => {
		const stages: Stages = new Map()

		expect(timed(stages, 'theme', () => 'drawn')).toBe('drawn')
		timed(stages, 'theme', () => 0)
		kept(stages, 'bytes', 1)

		expect(stages.get('theme')).toHaveLength(2)
		expect(stages.get('bytes')).toEqual([1])
	})

	it('reads the median and max of the samples, 0 for none', () => {
		expect(median([1, 3, 2])).toBe(2)
		expect(longest([1, 3, 2])).toBe(3)
		expect(median([])).toBe(0)
		expect(longest([])).toBe(0)
	})
})
