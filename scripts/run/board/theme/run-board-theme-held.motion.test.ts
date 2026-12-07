import { run_board_cells } from '#scripts/run/board/run-board-cells'
import { run_board_frame_fixture } from '#scripts/run/board/run-board-frame-fixture'
import { run_board_preparing } from '#scripts/run/board/run-board-preparing'
import { describe, expect, it } from 'vitest'
import { run_board_theme_held } from './run-board-theme-held'
import { run_board_theme_held_fixture } from './run-board-theme-held-fixture'
import type { ThemeRun } from './run-board-theme-run'

// The board goes on under the mark of a held effect: only the held effect's start waits. With an effect
// already running and the idle animation on screen, every frame the mark is over draws the theme as a
// board with nothing held draws it — the running effect's typing, the spinners and the tick advancing —
// and the mark holds back no frame's own preparing (`run-board-preparing.ts` → `may_render`).

const { ARRIVAL_TICK, PROGRESS_KEY, ROW_KEY, all, at_tick, frame, is_marked, typing_line } =
	run_board_theme_held_fixture
const { WORDS, layer, mark_of, may_render } = run_board_preparing
const { lines_of } = run_board_frame_fixture
const SCREEN = { rows: 24, columns: 80 }
const FRAMES = 12
const BOX_ROWS = 3
// The ROW's row on screen (0-based), its typing the running effect.
const ROW_LINE = 14

// A board whose ROW is already playing: added with nothing to wait on, as its sound was stored.
function playing(): ThemeRun {
	const { run } = run_board_theme_held_fixture.waiting_run()
	const { waits } = run

	run.waits = undefined
	run_board_theme_held.observe(run, [typing_line(ROW_KEY, 0)], at_tick(0))
	run.waits = waits

	return run
}

// `lines` without the rows the mark's box takes in `marked`.
function unboxed(lines: ReadonlyArray<string>, marked: ReadonlyArray<string>): Array<string> {
	const middle = marked.findIndex((line) => line.includes(WORDS))

	return lines.filter((_, index) => Math.abs(index - middle) >= BOX_ROWS - 1)
}

function frames(run: ThemeRun): Array<Array<string>> {
	return Array.from({ length: FRAMES }, (_, index) => frame(run, ARRIVAL_TICK + index))
}

describe('a board under the mark of a held effect', () => {
	it('draws every frame as a board with nothing held does, the mark over each', () => {
		const plain = playing()
		const held = playing()

		run_board_theme_held.observe(
			held,
			[typing_line(PROGRESS_KEY, ARRIVAL_TICK)],
			at_tick(ARRIVAL_TICK),
		)
		const under = frames(held)
		const unmarked = frames(plain)

		expect(under.map((lines) => is_marked(lines))).toStrictEqual(all(true, FRAMES))
		expect(under.map((lines) => unboxed(lines, lines))).toStrictEqual(
			unmarked.map((lines, index) => unboxed(lines, under[index] ?? [])),
		)
		expect(new Set(unmarked.map((lines) => lines[ROW_LINE])).size).toBeGreaterThan(1)
		expect(new Set(unmarked.map((lines) => lines.join('\n'))).size).toBe(FRAMES)
	})

	it('lets each frame under the mark make its sounds ready, as a render due alone does not', () => {
		const mark = mark_of()
		const canvas = run_board_cells.cells_of(SCREEN)

		layer(
			mark,
			() => false,
			undefined,
			() => true,
		).draw(canvas, at_tick(0))

		expect([mark.drawn, may_render(mark), is_marked(lines_of(canvas))]).toStrictEqual([
			false,
			true,
			true,
		])
	})
})
