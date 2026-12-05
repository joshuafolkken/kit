import { run_board_cells, type Cells } from './run-board-cells'
import { run_board_cells_ansi } from './run-board-cells-ansi'
import { run_board_fit } from './run-board-fit'
import type { Layer } from './run-board-layer'
import { run_board_row_key } from './run-board-row-key'
import { run_board_type_rows, type Typing, type TypingLine } from './run-board-type-rows'

// The typing layer of a live `run:board` frame in no theme while it moves smoothly: a row new to the
// board types in, its cells past the typed columns blank until each letter's moment, a cursor `█` right
// after the last letter typed, no typing color; so does a new notice (NOTICE) and new words on the now line (PROGRESS). A row typing
// over its saved line (joshuafolkken/kit#8457) and an empty seat's line whose words merely changed are
// drawn whole, as before.
// A themed board's theme layer types its own (`run-board-theme-layer.ts`; joshuafolkken/kit#8917).

const { BLANK, DEFAULT_STYLE } = run_board_cells
const { columns_at, next_letter_ms } = run_board_type_rows
// The cursor after the last letter typed, in the default style so it reads on any terminal.
const CURSOR = run_board_cells.char_id('█')

// The cells of `line`'s screen row from its typed columns at `at_ms` to its text's end blanked, the
// cursor in the first of them; the columns after it — what follows its end mark — stay whole. The
// cursor stands within the text's own columns, cut to the pane, so it never takes a cell the line has
// not: it is never past the pane's edge nor on the end mark, and it is gone once the line is typed.
function blanked(canvas: Cells, line: TypingLine, at_ms: number): void {
	const start = (line.row - 1) * canvas.columns
	const end = start + Math.min(run_board_fit.width_of(line.text), canvas.columns)
	const from = start + columns_at(line, at_ms)

	if (line.row > canvas.rows || from >= end) return
	run_board_cells_ansi.unpair(canvas, from)
	canvas.chars.fill(BLANK, from, end)
	canvas.styles.fill(DEFAULT_STYLE, from, end)
	canvas.chars[from] = CURSOR
}

// The first moment after `now_ms` a letter shows on any row; none once every row is typed through.
function next_of(lines: ReadonlyArray<TypingLine>, now_ms: number): number {
	return Math.min(Infinity, ...lines.map((line) => next_letter_ms(line, now_ms)))
}

// Whether `line` types: a row newly on the board, a new NOTICE or PROGRESS — not one typing over its
// saved line, nor one whose new key means only new words (`run-board-row-key.ts` → `is_reworded`).
function is_new_row(line: TypingLine): boolean {
	return line.under === undefined && !run_board_row_key.is_reworded(line.key)
}

function typing_layer(typing: Typing): Layer {
	const lines = typing.lines.filter((line) => is_new_row(line))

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
