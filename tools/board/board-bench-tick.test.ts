import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { board_bench_tick } from './board-bench-tick'

const SIZE = { rows: 24, columns: 80 }
const COUNT = 2

describe('board_bench_tick.ticks', () => {
	it('times `count` idle and `count` changed ticks, each by stage', () => {
		const { idle, changed } = board_bench_tick.ticks(createHash('sha256'), SIZE, 'wopr', COUNT)

		expect([...idle.keys()]).toEqual(['render', 'restyle', 'paint', 'total'])
		expect(idle.get('total')).toHaveLength(COUNT)
		expect(changed.get('total')).toHaveLength(COUNT)
	})
})
