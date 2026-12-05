import { describe, expect, it } from 'vitest'
import { board_bench_stats, type Stages } from './board-bench-stats'

const { kept, longest, median, timed } = board_bench_stats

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
