import { describe, expect, it } from 'vitest'
import { lane_average } from './lane-average'

// The mean and median `lane:stats` and `run:board`'s estimate report, none of nothing.

const ODD = [5, 1, 3]
const EVEN = [4, 1, 3, 2]

describe('lane_average', () => {
	it('averages the figures, none of none', () => {
		expect(lane_average.mean(ODD)).toBe(3)
		expect(lane_average.mean([])).toBeUndefined()
	})

	it('takes the middle figure of an odd count, in order', () => {
		expect(lane_average.median(ODD)).toBe(3)
	})

	it('takes the mean of the two middle figures of an even count', () => {
		expect(lane_average.median(EVEN)).toBe(2.5)
		expect(lane_average.median([])).toBeUndefined()
	})

	// joshuafolkken/kit#9499: the nearest-rank quantile the size growth factor reads.
	it('takes the nearest-rank quantile, the lowest figure at the smallest fraction, none of none', () => {
		expect(lane_average.quantile(EVEN, 0.75)).toBe(3)
		expect(lane_average.quantile(EVEN, 0)).toBe(1)
		expect(lane_average.quantile([], 0.75)).toBeUndefined()
	})

	it('leaves the figures it was given in their order', () => {
		const figures = [...EVEN]

		lane_average.median(figures)

		expect(figures).toStrictEqual(EVEN)
	})
})
