import { run_board_theme_host_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-fixture'
import type { DemoKey } from '#scripts/run/board/theme/host/run-board-theme-host-sample'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	Cell,
	Grid,
	ThemeLayout,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { ThemeDraw } from '#scripts/run/board/theme/run-board-theme-draw'
import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_note } from './run-board-theme-rk800-note'
import { run_board_theme_rk800_tables } from './run-board-theme-rk800-tables'

// joshuafolkken/kit#9096: the rk800 theme's small notice on the THROUGHPUT rule — read off the state
// of the tick, shown once over a NOTICE's last ticks and on past its end; a ROW raises none.

const { HOST } = run_board_theme_host_fixture
const { state_of } = run_board_theme_host_state
const { note } = run_board_theme_rk800_note
const { NOTE } = run_board_theme_rk800_tables
// A few ticks into a notice: past its fade in, inside its hold.
const SETTLED = NOTE.fade + 1
// Far enough to have typed any of the demo's lines.
const LONG_AFTER = 400

function board_copy(): Grid {
	return HOST.board.map((row) => row.map((cell): Cell => [cell[0], cell[1]]))
}

function drawn_at(key: Exclude<DemoKey, 'o' | 'x'>, tick: number, layout?: ThemeLayout): Grid {
	const grid = board_copy()
	const api = layout === undefined ? HOST.api : { ...HOST.api, layout }
	const draw: ThemeDraw = { api, grid, s: state_of(HOST.layout, HOST.events[key], tick), tick }

	note(draw)

	return grid
}

function rule_text(grid: Grid): string {
	return (grid[HOST.layout.level_spot.y] ?? []).map(([ch]) => ch).join('')
}

// The ticks of the demo's NOTICE on which the notice's words stand on the rule.
function noted_ticks(): Array<number> {
	const ticks = Array.from({ length: LONG_AFTER }, (_, tick) => tick)

	return ticks.filter((tick) => rule_text(drawn_at('n', tick)).includes(NOTE.words))
}

// The first tick the demo's ROW has finished typing on.
function row_typed_tick(): number {
	const ticks = Array.from({ length: LONG_AFTER }, (_, tick) => tick)

	return (
		ticks.find((tick) => {
			const { row } = state_of(HOST.layout, HOST.events.r, tick)

			return row.index >= 0 && !row.is_typing
		}) ?? -1
	)
}

describe('run_board_theme_rk800_note.note', () => {
	it('shows nothing on an idle board', () => {
		expect(drawn_at('i', SETTLED)).toStrictEqual(HOST.board)
	})

	it('raises PIPELINE INSTABILITY on the rule once, for its fades and its hold', () => {
		const ticks = noted_ticks()
		const [first = 0] = ticks

		expect(ticks).toHaveLength(NOTE.fade + NOTE.hold + NOTE.fade)
		expect(ticks.at(-1)).toBe(first + ticks.length - 1)
		expect(rule_text(drawn_at('n', first + SETTLED))).toContain(` ${NOTE.words} ${NOTE.up} `)
	})

	it('stands the notice a cell clear of the level', () => {
		const { x } = HOST.layout.level_spot
		const text = rule_text(drawn_at('n', (noted_ticks()[0] ?? 0) + SETTLED))

		expect(text.slice(0, x - NOTE.gap).endsWith(` ${NOTE.words} ${NOTE.up} `)).toBe(true)
	})

	it('shows nothing once a ROW has typed', () => {
		const tick = row_typed_tick() + SETTLED

		expect(drawn_at('r', tick)).toStrictEqual(HOST.board)
	})

	it('gives the notice up where the rule is too short for it', () => {
		const layout = { ...HOST.layout, level_spot: { ...HOST.layout.level_spot, x: NOTE.min_x } }

		expect(drawn_at('n', (noted_ticks()[0] ?? 0) + SETTLED, layout)).toStrictEqual(HOST.board)
	})
})
