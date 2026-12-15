import { run_board_motion_board_fixture } from '#scripts/run/board/run-board-motion-board-fixture'
import { run_board_theme_host_demo_compare_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-demo-compare-fixture'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { ThemeFactory } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_board_name } from '#scripts/run/board/theme/run-board-theme-board-name'
import { run_board_theme_demo_fixture } from '#scripts/run/board/theme/run-board-theme-demo-fixture'
import type { ThemeRegistry } from '#scripts/run/board/theme/run-board-theme-run'
import { describe, expect, it } from 'vitest'
import type { ThemeAddon } from './run-board-theme-addon-api'
import { run_board_theme_addon_boundary } from './run-board-theme-addon-boundary'

// The one testing entry a theme add-on's tests import kit by, beside the add-on API: the demo's board
// to draw a frame on, and kit's motion check, every board size in every scene, run on the add-on's own
// factory alone. The frame loop reads no theme catalog — a run's sounds are handed in
// (`run-board-theme-run.ts` → `RunSounds`), silent here — so kit's built-in themes stay out of it.

const { MATRIX, TIMEOUT_MS, expect_motion } = run_board_motion_board_fixture

// The registry the motion check reads the add-on's factory from: its own, for its value alone.
function registry_of(addon: ThemeAddon): ThemeRegistry {
	return (value) => (value === addon.value ? addon.factory : undefined)
}

// The motion check's suite for `addon`: one case a board size, each replaying every scene through the
// real frame loop and expecting every frame to keep every motion rule.
function motion_suite(addon: ThemeAddon): void {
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

// The boundary check's suite for the add-on whose files are in `directory` (its test's
// `import.meta.dirname`): each source file imports kit through the add-on API alone, each test through
// the API and this testing entry (`run-board-theme-addon-boundary.ts`).
function boundary_suite(directory: string): void {
	const { crossings, sources, tests } = run_board_theme_addon_boundary

	describe('the add-on boundary', () => {
		it('has source files to check', () => {
			expect(sources(directory).length).toBeGreaterThan(0)
		})

		it.each(sources(directory))('%s imports kit only through the add-on API entry', (name) => {
			expect(crossings(directory, name)).toStrictEqual([])
		})

		it.each(tests(directory))('%s imports kit only through the API and testing entries', (name) => {
			expect(crossings(directory, name)).toStrictEqual([])
		})
	})
}

// The add-on's factory with its board named as kit names it on a live board when its display name is
// free, `josh-` and its display name, else its value: what the demo's snaps show in the header. The name is read from the add-on's own
// definition, never from the loaded add-ons, so it does not depend on whether the add-on is built.
function demo_factory_of(addon: ThemeAddon): ThemeFactory {
	return run_board_theme_board_name.named_as(addon.factory, addon.def.display ?? addon.value)
}

// The demo comparators, handed the snaps the add-on carries (`snaps_of` its gzipped JSON lines).
const {
	check_problems,
	expect_demo_check,
	expect_demo_snaps,
	expect_level_at_edge,
	level_moved,
	snap_mismatches,
	snaps_of,
} = run_board_theme_host_demo_compare_fixture

const run_board_theme_addon_testing = {
	...run_board_theme_demo_fixture,
	PEAK_TICKS: run_board_theme_host_state.PEAK_TICKS,
	boundary_suite,
	check_problems,
	demo_factory_of,
	expect_demo_check,
	expect_demo_snaps,
	expect_level_at_edge,
	level_moved,
	motion_suite,
	registry_of,
	snap_mismatches,
	snaps_of,
}

export { run_board_theme_addon_testing }

export type {
	DemoSnap,
	SnapMask,
	SnapMismatch,
} from '#scripts/run/board/theme/host/run-board-theme-host-demo-compare-fixture'

export type { DemoKey } from '#scripts/run/board/theme/host/run-board-theme-host-sample'
export type { PlayedKey } from '#scripts/run/board/theme/run-board-theme-demo-fixture'
