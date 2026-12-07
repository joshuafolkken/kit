import type { Grid } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800 } from './run-board-theme-rk800'
import { run_board_theme_rk800_fixture } from './run-board-theme-rk800-fixture'
import { run_board_theme_rk800_moving } from './run-board-theme-rk800-moving'

// Whether the rk800 board moves between ticks: true while one of its effects reads the moment's share
// of the tick, so a tick it says still draws the same picture through the whole tick.

const { HOST, fresh_grid, state_at } = run_board_theme_rk800_fixture
const THEME = run_board_theme_rk800.theme(HOST.api)
const moving = run_board_theme_rk800_moving.moving_of(HOST.api)
const KEYS = ['i', 'n', 'p', 'r'] as const
const TICKS = Array.from({ length: 40 }, (_, index) => index * 11)
const HALF = 0.5
const HEAVY_TIMEOUT_MS = 60_000

// The board's own drawing of `key` at `time` ticks.
function drawn(key: (typeof KEYS)[number], time: number): Grid {
	const grid = fresh_grid()

	THEME.draw(grid, state_at(key, time), Math.floor(time))

	return grid
}

describe('run_board_theme_rk800_moving.moving_of', () => {
	it('moves while a NOTICE climbs to its peak', () => {
		expect(moving(state_at('n', 20))).toBe(true)
	})

	it(
		'draws the same picture through every tick it says still',
		() => {
			const still = KEYS.flatMap((key) =>
				TICKS.filter((tick) => !moving(state_at(key, tick))).map((tick) => ({ key, tick })),
			)
			const changed = still.filter(
				({ key, tick }) =>
					JSON.stringify(drawn(key, tick)) !== JSON.stringify(drawn(key, tick + HALF)),
			)

			expect(still.length).toBeGreaterThan(0)
			expect(changed).toStrictEqual([])
		},
		HEAVY_TIMEOUT_MS,
	)
})
