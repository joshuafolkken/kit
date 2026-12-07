import { run_board_theme_stress_fixture } from '#scripts/run/board/theme/run-board-theme-stress-fixture'
import { describe, expect, it } from 'vitest'
import { board_bench_smooth } from './board-bench-smooth'

// `josh board:bench --smooth`'s replay: every frame the real frame loop draws in a scene, timed, with
// the writes it made and their bytes.

const { SMALLEST } = run_board_theme_stress_fixture
const HEAVY_TIMEOUT_MS = 60_000
const SECOND_MS = 1000

describe('board_bench_smooth.measured', () => {
	it(
		'times every frame of a second of the scene, on the scene’s clock',
		async () => {
			const pair = { value: 'wopr', scene: 'n', board: SMALLEST, seconds: 1 } as const
			const smooth = await board_bench_smooth.measured({ ...pair, is_smooth: true })
			const ticked = await board_bench_smooth.measured({ ...pair, is_smooth: false })

			expect(smooth.frames.length).toBeGreaterThan(0)
			expect(smooth.writes).toBeGreaterThan(0)
			expect(smooth.bytes).toBeGreaterThan(0)
			expect(
				smooth.frames.every(({ at_ms, ms }) => at_ms >= 0 && at_ms <= SECOND_MS && ms >= 0),
			).toBe(true)
			expect(smooth.frames.length).toBeGreaterThanOrEqual(ticked.frames.length)
		},
		HEAVY_TIMEOUT_MS,
	)
})
