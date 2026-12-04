import { describe, expect, it } from 'vitest'
import { run_board_theme_defs } from './run-board-theme-defs'
import { run_board_theme_layer } from './run-board-theme-layer'
import { run_board_theme_layer_fixture } from './run-board-theme-layer-fixture'
import { run_board_theme_opening_ms } from './run-board-theme-opening-ms'
import { run_board_theme_registry } from './run-board-theme-registry'
import { run_board_theme_run } from './run-board-theme-run'

// A start asks its preparer for the opening before its first frame, by the screen's size alone
// (joshuafolkken/kit#9399 P6): every theme's opening there is as long as the one the theme layer times
// over a real board of that size, so the sound asked for is the one the first frame plays.

const { opening_ms, start_parts } = run_board_theme_opening_ms
const { SIZE, VIEW, base_canvas } = run_board_theme_layer_fixture
const ORIGIN_MS = 1_000_000

// The opening the theme layer times for `theme` drawn over the fixture's board.
function drawn_opening_ms(theme: (typeof run_board_theme_defs.THEMES)[number]): number {
	const run = run_board_theme_run.run_of(theme, run_board_theme_registry.factory_of)

	run_board_theme_layer.theme_layer(run, VIEW).draw(base_canvas(), ORIGIN_MS)

	return run_board_theme_run.part_ms(run, 'opening')
}

describe('run_board_theme_opening_ms.opening_ms', () => {
	it.each(run_board_theme_defs.THEMES)('is %s’s opening as its first frame times it', (theme) => {
		const ms = opening_ms(theme, SIZE)

		expect(ms).toBeGreaterThan(0)
		expect(ms).toBe(drawn_opening_ms(theme))
	})
})

describe('run_board_theme_opening_ms.start_parts', () => {
	it('asks the opening of a known theme and size, and nothing where either is unknown', () => {
		expect(start_parts('rk800', SIZE)).toStrictEqual([['opening', opening_ms('rk800', SIZE)]])
		expect([start_parts(undefined, SIZE), start_parts('rk800', undefined)]).toStrictEqual([[], []])
	})
})
