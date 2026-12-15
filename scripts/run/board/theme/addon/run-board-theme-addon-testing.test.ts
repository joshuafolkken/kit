import { run_board_theme_host_demo_compare_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-demo-compare-fixture'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_theme_demo_fixture } from '#scripts/run/board/theme/run-board-theme-demo-fixture'
import { run_board_theme_display } from '#scripts/run/board/theme/run-board-theme-display'
import { describe, expect, it } from 'vitest'
import { run_board_theme_addon_fixture } from './run-board-theme-addon-fixture'
import { run_board_theme_addon_testing } from './run-board-theme-addon-testing'

// The testing entry: the demo's board pieces kit's own theme tests use, and the motion check's registry
// read from an add-on's own factory. The motion suite itself runs in each add-on's motion test.

const { ADDON } = run_board_theme_addon_fixture
const { registry_of } = run_board_theme_addon_testing

describe('run_board_theme_addon_testing demo comparators (joshuafolkken/kit#9651)', () => {
	it('hands out kit’s own comparators, not copies', () => {
		expect(run_board_theme_addon_testing).toMatchObject({
			check_problems: run_board_theme_host_demo_compare_fixture.check_problems,
			expect_demo_check: run_board_theme_host_demo_compare_fixture.expect_demo_check,
			expect_demo_snaps: run_board_theme_host_demo_compare_fixture.expect_demo_snaps,
			expect_level_at_edge: run_board_theme_host_demo_compare_fixture.expect_level_at_edge,
			level_moved: run_board_theme_host_demo_compare_fixture.level_moved,
			snap_mismatches: run_board_theme_host_demo_compare_fixture.snap_mismatches,
			snaps_of: run_board_theme_host_demo_compare_fixture.snaps_of,
		})
	})

	it('names the add-on’s board as kit names it, the rest of its theme its own', () => {
		const theme = run_board_theme_addon_testing.demo_factory_of(ADDON)(
			run_board_theme_demo_fixture.HOST.api,
		)

		expect(theme.board).toBe(`josh-${ADDON.value}`)
		expect(theme.name).toBe(ADDON.factory(run_board_theme_demo_fixture.HOST.api).name)
	})

	it('names the board after the add-on’s own display name, which no loaded add-on holds', () => {
		const shown = { ...ADDON, def: { ...ADDON.def, display: 'fixture-shown' } }
		const theme = run_board_theme_addon_testing.demo_factory_of(shown)(
			run_board_theme_demo_fixture.HOST.api,
		)

		expect(run_board_theme_display.display_of(ADDON.value)).toBe(ADDON.value)
		expect(theme.board).toBe('josh-fixture-shown')
	})
})

describe('run_board_theme_addon_testing', () => {
	it('hands out the demo fixture’s board pieces, not copies', () => {
		expect(run_board_theme_addon_testing.HOST).toBe(run_board_theme_demo_fixture.HOST)
		expect(run_board_theme_addon_testing.draw_at).toBe(run_board_theme_demo_fixture.draw_at)
		expect(run_board_theme_addon_testing.row_text).toBe(run_board_theme_demo_fixture.row_text)
		expect(run_board_theme_addon_testing.panel_text).toBe(run_board_theme_demo_fixture.panel_text)
		expect(run_board_theme_addon_testing.PEAK_TICKS).toBe(run_board_theme_host_state.PEAK_TICKS)
	})

	it('reads the add-on’s own factory for its value, and none for another', () => {
		const registry = registry_of(ADDON)

		expect(registry(ADDON.value)).toBe(ADDON.factory)
		expect(registry('wopr')).toBeUndefined()
		expect(registry('')).toBeUndefined()
	})

	it('draws a demo event onto a fresh grid', () => {
		const draw = run_board_theme_addon_testing.draw_at('n', 1)

		expect(draw.grid).toStrictEqual(run_board_theme_addon_testing.fresh_grid())
		expect(draw.tick).toBe(1)
	})
})
