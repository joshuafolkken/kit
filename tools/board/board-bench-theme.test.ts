import { createHash } from 'node:crypto'
import { run_board_motion_fixture } from '#scripts/run/board/run-board-motion-fixture'
import { run_board_theme_stress_fixture } from '#scripts/run/board/theme/run-board-theme-stress-fixture'
import { describe, expect, it } from 'vitest'
import type { Stages } from './board-bench-stats'
import { board_bench_theme, type Bench } from './board-bench-theme'

const [SMALLEST] = run_board_theme_stress_fixture.MATRIX
const FRAMES = 3
const TIMEOUT_MS = 30_000

function bench_of(): Bench {
	if (SMALLEST === undefined) throw new Error('no stress board')

	return { board: SMALLEST, frames: FRAMES, hash: createHash('sha256') }
}

describe('board_bench_theme', () => {
	it(
		'times every scene’s turns but the first, which builds the theme',
		() => {
			const found = board_bench_theme.theme_bench(bench_of(), 'wopr')
			const turns = run_board_motion_fixture.SCENES.length * (FRAMES - 1)

			expect(found.turn.get('total')).toHaveLength(turns)
			expect(found.turn.get('theme')).toHaveLength(turns)
		},
		TIMEOUT_MS,
	)

	it('writes a switch frame over a cleared screen: every stage once', () => {
		const stages: Stages = new Map()

		board_bench_theme.switched(stages, bench_of(), 'trace')

		expect([...stages.keys()]).toEqual([
			'restyle',
			'paint',
			'theme',
			'diff',
			'encode',
			'bytes',
			'total',
		])
		expect(stages.get('bytes')?.[0]).toBeGreaterThan(0)
	})
})
