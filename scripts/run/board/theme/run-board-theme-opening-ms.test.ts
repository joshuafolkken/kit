import { run_board_sound_prepare_ask } from '#scripts/run/board/sound/run-board-sound-prepare-ask'
import { describe, expect, it } from 'vitest'
import { run_board_theme_defs } from './run-board-theme-defs'
import { run_board_theme_layer } from './run-board-theme-layer'
import { run_board_theme_layer_fixture } from './run-board-theme-layer-fixture'
import { run_board_theme_opening_ms } from './run-board-theme-opening-ms'
import { run_board_theme_registry } from './run-board-theme-registry'
import { run_board_theme_run } from './run-board-theme-run'

// A start asks its preparer for the opening before its first frame, and for the ending ahead of the
// exit, by the screen's size alone (joshuafolkken/kit#9399 P6): every theme's opening and ending there
// are as long as the ones the theme layer times over a real board of that size — the length the exit
// asks its ending by (`run-board-theme-keys.ts` → `play_ending`) — so the sound asked for is the one
// played.

const { part_ms, start_parts } = run_board_theme_opening_ms
const { SIZE, VIEW, base_canvas } = run_board_theme_layer_fixture
const ORIGIN_MS = 1_000_000
const PARTS = ['opening', 'ending'] as const
const CASES = run_board_theme_defs.THEMES.flatMap((theme) =>
	PARTS.map((name) => [theme, name] as const),
)

// The part the theme layer times for `theme` drawn over the fixture's board.
function drawn_ms(
	theme: (typeof run_board_theme_defs.THEMES)[number],
	name: (typeof PARTS)[number],
): number {
	const run = run_board_theme_run.run_of(theme, run_board_theme_registry.factory_of)

	run_board_theme_layer.theme_layer(run, VIEW).draw(base_canvas(), ORIGIN_MS)

	return run_board_theme_run.part_ms(run, name)
}

describe('run_board_theme_opening_ms.part_ms', () => {
	it.each(CASES)('is %s’s %s as the drawn board times it', (theme, name) => {
		const ms = part_ms(theme, SIZE, name)

		expect(ms).toBeGreaterThan(0)
		expect(ms).toBe(drawn_ms(theme, name))
	})
})

describe('run_board_theme_opening_ms.start_parts', () => {
	it('waits for the opening and asks the ending ahead, by the ids the exit asks', () => {
		const { waited, ahead } = start_parts('rk800', SIZE)
		const exit = run_board_sound_prepare_ask.part_ask('rk800', [
			'ending',
			drawn_ms('rk800', 'ending'),
		])

		expect(waited).toStrictEqual([['opening', part_ms('rk800', SIZE, 'opening')]])
		expect(
			ahead.map((part) => run_board_sound_prepare_ask.part_ask('rk800', part).id),
		).toStrictEqual([exit.id])
	})

	it('asks nothing where the size is unknown', () => {
		expect(start_parts('rk800', undefined)).toStrictEqual({ waited: [], ahead: [] })
	})
})
