import type { Cells } from '#scripts/run/board/run-board-cells'
import { describe, expect, it } from 'vitest'
import { run_board_theme_defs } from './run-board-theme-defs'
import { run_board_theme_layer } from './run-board-theme-layer'
import { run_board_theme_layer_fixture } from './run-board-theme-layer-fixture'
import { run_board_theme_registry } from './run-board-theme-registry'
import { run_board_theme_run, type ThemeRun, type ThemeValue } from './run-board-theme-run'

// joshuafolkken/kit#9399: the run's origin fixed after the moment the theme layer draws — a key or the
// second's observe asks the tick at the moment itself, the layer draws the sound's delay behind it — is
// tick 0 for that frame, never a tick before it: a theme that picks from a list by the tick
// (`run-board-theme-host-grid.ts` → `pick`) found no item at a negative one and threw.

const { end_part, run_of, tick_at } = run_board_theme_run
const { VIEW, base_canvas } = run_board_theme_layer_fixture
const ORIGIN_MS = 1_000_000
const DELAY_MS = 120
const TICK_MS = 50

// A run of `value` past its opening, its board drawn on its own timeline.
function board_run(value: ThemeValue): ThemeRun {
	const run = run_of(value, run_board_theme_registry.factory_of)

	end_part(run)

	return run
}

// The canvas the theme layer leaves drawing `run` at `at_ms`, `delay_ms` behind it.
function drawn(run: ThemeRun, at_ms: number, delay_ms: number): Cells {
	const canvas = base_canvas()

	run_board_theme_layer.theme_layer(run, VIEW, () => delay_ms).draw(canvas, at_ms)

	return canvas
}

function cells_of(cells: Cells): Array<Array<number>> {
	return [[...cells.chars], [...cells.styles]]
}

describe('run_board_theme_run.tick_at before its origin', () => {
	it('is tick 0 for a moment before the origin, and counts on from it', () => {
		const run = board_run('wopr')

		expect(tick_at(run, ORIGIN_MS)).toBe(0)
		expect([1, TICK_MS, TICK_MS * TICK_MS].map((ms) => tick_at(run, ORIGIN_MS - ms))).toStrictEqual(
			[0, 0, 0],
		)
		expect(tick_at(run, ORIGIN_MS + TICK_MS)).toBe(1)
	})
})

describe('run_board_theme_layer with the origin fixed after its frame’s moment', () => {
	it.each(run_board_theme_defs.THEMES)('draws %s at tick 0 without throwing', (theme) => {
		const late = board_run(theme)
		const fresh = board_run(theme)

		tick_at(late, ORIGIN_MS)
		tick_at(fresh, ORIGIN_MS)

		expect(cells_of(drawn(late, ORIGIN_MS, DELAY_MS))).toStrictEqual(
			cells_of(drawn(fresh, ORIGIN_MS, 0)),
		)
	})
})
