import { describe, expect, it } from 'vitest'
import type { Measured } from './board-bench-smooth'
import { board_bench_smooth_lines } from './board-bench-smooth-lines'

// `josh board:bench --smooth`'s figures and lines for one pair: the frame times' spread, the frames
// over the ceiling's budget and over a 120 Hz refresh, and the CPU a second took.

const { BUDGET_MS, REFRESH_MS, cold_line, figures_of, line_of } = board_bench_smooth_lines
const SECONDS = 2
const MEASURED: Measured = {
	frames: [
		{ at_ms: 0, ms: 1, cpu_ms: 1 },
		{ at_ms: 8, ms: 2, cpu_ms: 2 },
		{ at_ms: 16, ms: 8.2, cpu_ms: 4 },
		{ at_ms: 24, ms: 9, cpu_ms: 5 },
	],
	writes: 3,
	bytes: 4500,
	loop_cpu_ms: 30,
}

describe('board_bench_smooth_lines.figures_of', () => {
	it('spreads the frame times, counts the frames over budget and refresh, and the CPU a second', () => {
		const figures = figures_of(MEASURED, SECONDS)

		expect([BUDGET_MS, REFRESH_MS]).toStrictEqual([8, 1000 / 120])
		expect(figures).toMatchObject({
			frames: 4,
			writes: 3,
			bytes: 4500,
			max_ms: 9,
			p99_ms: 9,
			over_budget: 2,
			over_refresh: 1,
			frame_cpu_per_s: 6,
			loop_cpu_per_s: 15,
		})
		expect(figures.slow.map(({ at_ms }) => at_ms)).toStrictEqual([16, 24])
	})

	it('reads no frame as no time', () => {
		const figures = figures_of({ frames: [], writes: 0, bytes: 0, loop_cpu_ms: 0 }, 1)

		expect([figures.median_ms, figures.p95_ms, figures.over_budget]).toStrictEqual([0, 0, 0])
	})
})

describe('board_bench_smooth_lines.line_of', () => {
	it('names the pair and says its figures on one line', () => {
		const result = {
			...figures_of(MEASURED, SECONDS),
			theme: 'wopr',
			scene: 'n',
			board: '80x24',
			mode: 'on' as const,
		}
		const line = line_of(result)

		expect(line.startsWith('wopr 80x24 n on')).toBe(true)
		expect(line).toContain('frames 4 writes 3')
		expect(line).toContain('kB 5')
		expect(line).toContain('>8.0 2 (50.00%)')
		expect(line).toContain('>8.33 1 (25.00%)')
		expect(line).toContain('cpu ms/s 6/15')
	})
})

describe('board_bench_smooth_lines.cold_line', () => {
	it('says a theme’s first frame and the next, no theme as none', () => {
		const cold = { value: '' as const, board: '80x24', first_ms: 12.345, second_ms: 1.5 }

		expect(cold_line(cold)).toBe('cold none 80x24  first 12.35 ms  next 1.50 ms')
		expect(cold_line({ ...cold, value: 'flux' })).toContain('cold flux 80x24')
	})
})
