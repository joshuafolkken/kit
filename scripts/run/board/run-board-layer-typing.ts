import { run_board_cells, type Cells } from './run-board-cells'
import { run_board_cells_ansi } from './run-board-cells-ansi'
import { run_board_fit } from './run-board-fit'
import type { Layer } from './run-board-layer'
import { run_board_type_rows, type Typing, type TypingLine } from './run-board-type-rows'

// The typing layer of a live `run:board` frame in no theme while it moves smoothly: a row new to the
// board types in, its cells past the typed columns blank until each letter's moment, plain — no cursor,
// no typing color. A row typing over its saved line (joshuafolkken/kit#8457) is drawn whole, as before.
// A themed board's theme layer types its own (`run-board-theme-layer.ts`; joshuafolkken/kit#8917).

const { BLANK, DEFAULT_STYLE } = run_board_cells
const { columns_at, next_letter_ms } = run_board_type_rows

// The cells of `line`'s screen row from its typed columns at `at_ms` to its text's end blanked; the
// columns after it — what follows its end mark — stay whole.
function blanked(canvas: Cells, line: TypingLine, at_ms: number): void {
	const start = (line.row - 1) * canvas.columns
	const end = start + Math.min(run_board_fit.width_of(line.text), canvas.columns)
	const from = start + columns_at(line, at_ms)

	if (line.row > canvas.rows || from >= end) return
	run_board_cells_ansi.unpair(canvas, from)
	canvas.chars.fill(BLANK, from, end)
	canvas.styles.fill(DEFAULT_STYLE, from, end)
}

// The first moment after `now_ms` a letter shows on any row; none once every row is typed through.
function next_of(lines: ReadonlyArray<TypingLine>, now_ms: number): number {
	return Math.min(Infinity, ...lines.map((line) => next_letter_ms(line, now_ms)))
}

function typing_layer(typing: Typing): Layer {
	const lines = typing.lines.filter((line) => line.under === undefined)

	return {
		is_decor: false,
		next_change_ms: (now_ms) => next_of(lines, now_ms),
		draw: (canvas: Cells, at_ms: number) => {
			for (const line of lines) blanked(canvas, line, at_ms)
		},
	}
}

const run_board_layer_typing = { typing_layer }

export { run_board_layer_typing }
