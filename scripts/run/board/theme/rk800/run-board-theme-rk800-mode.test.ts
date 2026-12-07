import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_fixture } from './run-board-theme-rk800-fixture'
import { run_board_theme_rk800_mode, type Mode } from './run-board-theme-rk800-mode'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'

// The rk800 theme's scan mode over a ROW: the board in fifteen blocks, each flashing to the settled
// grey on its own ticks of the entry and back to the room's colour behind the exit's bright front;
// the new lane's row keeps its colour throughout.

const {
	BORDERS,
	EXIT,
	SETTLED,
	TONE,
	VIEW,
	VIEW_STAY,
	block_at,
	is_leaving,
	level_at,
	mode_of,
	pane_style,
	scan_mode,
} = run_board_theme_rk800_mode
const { STAMP } = run_board_theme_rk800_data
const { ink } = run_board_theme_rk800_parts
const { HOST, draw_at } = run_board_theme_rk800_fixture
// The demo's ROW starts typing on tick 10; its lane has typed by tick 140.
const START = 10
const TYPED = 140
const SIDE = 100
const LAST = SIDE - 1
const HALF = SIDE / 2
// The board's top left block, its middle one and its last.
const CORNER = 0
const MIDDLE = 7
const END = 14

function entering(age: number): Mode {
	return { w: SIDE, h: SIDE, age, leaving: -1 }
}

function leaving(ticks: number): Mode {
	return { w: SIDE, h: SIDE, age: SIDE, leaving: ticks }
}

describe('run_board_theme_rk800_mode.block_at', () => {
	it('cuts the board into five columns of three rows, counted row by row', () => {
		expect(BORDERS.x.length * BORDERS.y.length).toBe(END + 1)
		expect([block_at(entering(0), 0, 0), block_at(entering(0), HALF, HALF)]).toStrictEqual([
			CORNER,
			MIDDLE,
		])
		expect(block_at(entering(0), LAST, LAST)).toBe(END)
	})
})

describe('run_board_theme_rk800_mode.level_at entering', () => {
	it('keeps the room for two ticks and stands settled from the seventh', () => {
		const corners = [1, 2, 5, 6, 7].map((age) => level_at(entering(age), 0, 0))

		expect(corners).toStrictEqual(['r', 'r', 'm', 'g', 'g'])
	})

	it('settles the middle block first', () => {
		expect([1, 2].map((age) => level_at(entering(age), HALF, HALF))).toStrictEqual(['r', 'g'])
	})
})

describe('run_board_theme_rk800_mode.level_at leaving', () => {
	it('gives a block back to the room behind the bright front, the outside first', () => {
		const corners = [1, 2, 3].map((ticks) => level_at(leaving(ticks), 0, 0))
		const middles = [5, 6, 7].map((ticks) => level_at(leaving(ticks), HALF, HALF))

		expect(corners).toStrictEqual(['g', 'w', 'r'])
		expect(middles).toStrictEqual(['g', 'w', 'r'])
	})
})

describe('run_board_theme_rk800_mode.mode_of', () => {
	it('counts the ROW’s age and starts the exit its ticks before the tail ends', () => {
		const typing = mode_of(draw_at('r', START + VIEW.clear))
		const staying = mode_of(draw_at('r', TYPED + VIEW_STAY - 1))
		const gone = mode_of(draw_at('r', TYPED + VIEW_STAY))

		expect(VIEW_STAY).toBe(STAMP.tail - EXIT.ticks)
		expect([typing.age, typing.leaving]).toStrictEqual([VIEW.clear, -1])
		expect([is_leaving(typing), is_leaving(staying), is_leaving(gone)]).toStrictEqual([
			false,
			false,
			true,
		])
		expect(gone.leaving).toBe(0)
	})
})

describe('run_board_theme_rk800_mode.pane_style', () => {
	it('gives each flash level a pane of its own', () => {
		const styles = [TONE.w, TONE.p, TONE.m].map((tone) => pane_style(tone))

		expect(new Set(styles).size).toBe(styles.length)
	})
})

describe('run_board_theme_rk800_mode.scan_mode', () => {
	it('leaves the board as it is on the ROW’s first tick', () => {
		const draw = draw_at('r', START)

		scan_mode(draw, mode_of(draw))
		expect(draw.grid).toStrictEqual(HOST.board)
	})

	it('settles every cell grey but the new lane’s row, no glyph moved', () => {
		const draw = draw_at('r', START + VIEW.clear)
		const lane = draw.s.row.span.y

		scan_mode(draw, mode_of(draw))

		const others = draw.grid.filter((_, y) => y !== lane).flat()

		expect(new Set(others.map(([, style]) => style))).toStrictEqual(new Set([ink(SETTLED)]))
		expect(draw.grid[lane]).toStrictEqual(HOST.board[lane])
		expect(draw.grid.map((row) => row.map(([ch]) => ch))).toStrictEqual(
			HOST.board.map((row) => row.map(([ch]) => ch)),
		)
	})
})
