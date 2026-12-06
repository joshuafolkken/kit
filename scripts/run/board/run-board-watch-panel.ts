import { run_board_cut_styled } from './run-board-cut-styled'
import { run_board_fit } from './run-board-fit'
import { run_board_row_key } from './run-board-row-key'

// joshuafolkken/kit#8607: the pinned issues' watch panel laid over the header's first lines, one pin a
// line, its widest line ending on the rules' right end. A header line running into the panel is cut
// with `…`; a header line no pin sits beside is left as it is. Widths are the drawn columns, which a
// theme and an icon set keep (`run-board-theme-glyphs.ts`), so the panel lines up in every look.

const GAP = '  '
const ELLIPSIS = '…'
// The fewest header columns kept beside the panel; a narrower board draws the header alone.
const MIN_HEADER_WIDTH = 40
// The panel's fewest columns (joshuafolkken/kit#8917): the confirmed demo's pins column, the rules'
// last 13, so the panel starts on one column whatever its pins' widths.
const PANEL_WIDTH = 13

const { width_of } = run_board_fit

// `text` cut with `…` to `limit` columns; as it is where it fits.
function cut_text(text: string, limit: number): string {
	if (width_of(text) <= limit) return text

	return `${run_board_cut_styled.cut_styled(text, limit - ELLIPSIS.length)}${ELLIPSIS}`
}

// `line` cut with `…` to `limit` columns, the pin `row` after it in its own columns. The padding and the
// pin follow the line's end mark, so a typing header row types its own words alone
// (`run-board-row-key.ts`).
function fitted(line: string, row: string, limit: number): string {
	const cut = cut_text(run_board_row_key.split_key(line).text, limit)
	const padding = ' '.repeat(Math.max(0, limit - width_of(cut)))

	return run_board_row_key.rekeyed(line, cut, `${padding}${GAP}${row}`)
}

// A header `line` kept within the pane's `columns`, cut with `…` as a line beside the panel is, its key
// and what follows its end mark kept, so it never wraps onto a second screen row — a long notice's
// words, demo mode's sample too (`run-board-demo-typed.ts`).
function within(line: string, columns: number): string {
	const { text, suffix } = run_board_row_key.split_key(line)
	const room = columns - width_of(suffix)

	if (width_of(text) <= room) return line

	return run_board_row_key.rekeyed(line, cut_text(text, room), suffix)
}

// The header `lines` with the panel's `rows` at their right, the panel ending at `rule_width`.
function composed(
	lines: ReadonlyArray<string>,
	rows: ReadonlyArray<string>,
	rule_width: number,
): Array<string> {
	const limit = rule_width - Math.max(PANEL_WIDTH, ...rows.map((row) => width_of(row))) - GAP.length

	if (rows.length === 0 || limit < MIN_HEADER_WIDTH) return [...lines]

	return lines.map((line, index) => {
		const row = rows[index]

		return row === undefined ? line : fitted(line, row, limit)
	})
}

const run_board_watch_panel = { GAP, MIN_HEADER_WIDTH, PANEL_WIDTH, composed, within }

export { run_board_watch_panel }
