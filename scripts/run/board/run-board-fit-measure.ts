import { stripVTControlCharacters } from 'node:util'
import string_width from 'string-width'
import { run_board_hit_mark } from './run-board-hit-mark'
import { run_board_row_key } from './run-board-row-key'

// The rows a `run:board` line takes on screen (`run-board-fit.ts`): a line wider than the pane wraps,
// so every line is counted by the rows it takes, not as one.

// A line of printable ASCII alone takes a column a character, so `string-width` is spared it.
const PRINTABLE_ASCII = /^[ -~]*$/u

// The widths measured so far. A fit weighs a frame for every cut of its order, each repeating most of
// the last one's lines, and the next redraw draws nearly the same lines and cells again, so each is
// measured once (joshuafolkken/kit#5185). Let go whole once it holds `WIDTHS_KEPT`, so a long-running
// board does not keep every line it stopped drawing.
const WIDTHS_KEPT = 10_000
const widths = new Map<string, number>()

function measured(plain: string): number {
	return PRINTABLE_ASCII.test(plain) ? plain.length : string_width(plain)
}

// The columns a line takes on screen: its color escapes, its row's key and its click marks take none,
// an emoji two.
function width_of(line: string): number {
	const known = widths.get(line)

	if (known !== undefined) return known
	if (widths.size >= WIDTHS_KEPT) widths.clear()

	const bare = run_board_hit_mark.unmarked(run_board_row_key.without_key(line))
	const width = measured(stripVTControlCharacters(bare))

	widths.set(line, width)

	return width
}

function height_of(line: string, columns: number): number {
	return Math.max(1, Math.ceil(width_of(line) / Math.max(1, columns)))
}

function heights(lines: ReadonlyArray<string>, columns: number): number {
	return lines.reduce((sum, line) => sum + height_of(line, columns), 0)
}

const run_board_fit_measure = { height_of, heights, width_of }

export { run_board_fit_measure }
