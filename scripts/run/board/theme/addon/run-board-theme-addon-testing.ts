import { run_board_motion_board_fixture } from '#scripts/run/board/run-board-motion-board-fixture'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_theme_defs } from '#scripts/run/board/theme/run-board-theme-defs'
import { run_board_theme_demo_fixture } from '#scripts/run/board/theme/run-board-theme-demo-fixture'
import type { ThemeRegistry } from '#scripts/run/board/theme/run-board-theme-run'
import { describe, it } from 'vitest'
import type { ThemeAddon } from './run-board-theme-addon-api'

// The one testing entry a theme add-on's tests import kit by, beside the add-on API: the demo's board
// to draw a frame on, and kit's motion check, every board size in every scene, run on the add-on's own
// factory. The frame loop reads the add-on's row (its board's name, its sound) by its value, so the
// suite admits the add-on to kit's theme definitions first (`run-board-theme-defs.ts` → `admit`).

const { MATRIX, TIMEOUT_MS, expect_motion } = run_board_motion_board_fixture

// The registry the motion check reads the add-on's factory from: its own, for its value alone.
function registry_of(addon: ThemeAddon): ThemeRegistry {
	return (value) => (value === addon.value ? addon.factory : undefined)
}

// The motion check's suite for `addon`: one case a board size, each replaying every scene through the
// real frame loop and expecting every frame to keep every motion rule.
function motion_suite(addon: ThemeAddon): void {
	run_board_theme_defs.admit(addon)
	const boards = MATRIX.map(
		(board) => [`${String(board.columns)}x${String(board.rows)}`, board] as const,
	)

	describe(`${addon.value} motion — every board size, every scene`, () => {
		it.each(boards)(
			'%s keeps every motion rule in every scene',
			async (_size, board) => {
				await expect_motion(board, addon.value, registry_of(addon))
			},
			TIMEOUT_MS,
		)
	})
}

const run_board_theme_addon_testing = {
	...run_board_theme_demo_fixture,
	PEAK_TICKS: run_board_theme_host_state.PEAK_TICKS,
	motion_suite,
	registry_of,
}

export { run_board_theme_addon_testing }

export type { DemoKey } from '#scripts/run/board/theme/host/run-board-theme-host-sample'
export type { PlayedKey } from '#scripts/run/board/theme/run-board-theme-demo-fixture'
