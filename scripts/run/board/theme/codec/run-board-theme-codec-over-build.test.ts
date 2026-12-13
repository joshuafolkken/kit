import { run_board_theme_host_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-fixture'
import type { Grid } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { describe, expect, it } from 'vitest'
import { run_board_theme_codec_over_build } from './run-board-theme-codec-over-build'
import { run_board_theme_codec_over_title } from './run-board-theme-codec-over-title'

// The ending's title built from streaks flying in: nothing before the build starts, streaks on the
// way, the hollow letters left behind once every streak has passed.

const { BUILD, title_built } = run_board_theme_codec_over_build
const { lettering } = run_board_theme_codec_over_title
const { HOST } = run_board_theme_host_fixture
const COLORS = { stroke: '1;1;1', face: '2;2;2', side_stroke: '3;3;3', side: '4;4;4' }
const DONE = 1000
const STREAK = '━'

function built(time: number): Grid {
	const grid = HOST.api.board.map((row) => [...row])
	const title = lettering('LINK LOST', HOST.layout.w)

	title_built({ grid, at: { y: 1, x: 0 }, title, time, ink: (color) => color, colors: COLORS })

	return grid
}

function text_of(grid: Grid): string {
	return grid.map((row) => row.map(([ch]) => ch).join('')).join('\n')
}

describe('run_board_theme_codec_over_build.title_built', () => {
	it('leaves the grid as it is before the build starts', () => {
		expect(text_of(built(0))).toBe(text_of(built(-1)))
		expect(BUILD.start).toBeGreaterThan(0)
	})

	it('flies streaks in while it builds', () => {
		expect(text_of(built(BUILD.start + BUILD.flight / 2))).toContain(STREAK)
	})

	it('leaves the hollow letters and no streak once built', () => {
		const text = text_of(built(DONE))

		expect(text).toContain('┌')
		expect(text).not.toContain(STREAK)
	})
})
