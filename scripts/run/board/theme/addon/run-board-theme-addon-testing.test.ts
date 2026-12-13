import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_theme_demo_fixture } from '#scripts/run/board/theme/run-board-theme-demo-fixture'
import { describe, expect, it } from 'vitest'
import { run_board_theme_addon_fixture } from './run-board-theme-addon-fixture'
import { run_board_theme_addon_testing } from './run-board-theme-addon-testing'

// The testing entry: the demo's board pieces kit's own theme tests use, and the motion check's registry
// read from an add-on's own factory. The motion suite itself runs in each add-on's motion test.

const { ADDON } = run_board_theme_addon_fixture
const { registry_of } = run_board_theme_addon_testing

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
