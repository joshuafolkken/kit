import { lane_paused_text } from '#scripts/lane/lane-paused-text'
import { run_board_fit } from '#scripts/run/board/run-board-fit'
import { run_board_labels } from '#scripts/run/board/run-board-labels'
import type { BoardRow } from '#scripts/run/board/run-board-layout'
import { run_board_pause_words } from '#scripts/run/board/run-board-pause-words'

// A row's title and the reason it makes room for — pure. A title is cut to the title column; a row
// that says why it waits, or draws a tail, keeps its line on a narrow pane, its title giving up the
// columns the line runs over — down to nothing — and its reason the rest; a lane row past that gives up
// its tail's cells (`run-board-render-shed.ts`).

// The columns a terminal row gives its title: a longer one is cut to an ellipsis.
const TITLE_LIMIT = 48
// The least a title is cut to where a narrow pane keeps the row's line: none, so the line keeps its
// tail's cells before its title (joshuafolkken/kit#8990).
const TITLE_FLOOR = 0
const ELLIPSIS = '…'

// What a row gives up to stay on one line: the columns its title is cut to, and the columns cut off
// its reason's end.
interface RowCut {
	title_limit: number
	reason_cut: number
}

const WHOLE: RowCut = { title_limit: TITLE_LIMIT, reason_cut: 0 }
const WHOLE_TAIL_STATES: ReadonlySet<string> = new Set(['stopped', 'parked', 'human'])

// A reason whose end a narrow pane may cut: the fallback, and a linked reason on any row but a parked
// one, whose recorded reason names its next action and so keeps its end (joshuafolkken/kit#7849).
function has_short_reason(row: BoardRow): boolean {
	const is_linked = row.state !== 'parked' && row.reason?.evidence_url !== undefined

	return is_linked || row.reason?.tail === run_board_pause_words.FALLBACK
}

function keeps_tail(row: BoardRow): boolean {
	if (has_short_reason(row)) return false

	return WHOLE_TAIL_STATES.has(row.state) || row.reason?.icon === run_board_labels.STATE_ICONS.human
}

// A title cut to the title column, so every time after it starts in one column; nothing at a column of
// none (joshuafolkken/kit#8990).
function title_of(title = '', limit = TITLE_LIMIT): string {
	if (limit <= 0) return ''

	return title.length > limit ? `${title.slice(0, limit - 1)}${ELLIPSIS}` : title
}

// A number right-aligned in a column `width` wide, the blanks outside its link so only the text is
// underlined — the number column's and the findings' (joshuafolkken/kit#10001).
function right_aligned(text: string, width: number, link: (text: string) => string): string {
	return `${' '.repeat(Math.max(0, width - text.length))}${link(text)}`
}

const GRAPHEMES = new Intl.Segmenter()

// The text cut to `columns` terminal columns — a wide character takes two — ending on an ellipsis.
function columns_cut(text: string, columns: number): string {
	let kept = ''

	for (const { segment } of GRAPHEMES.segment(text)) {
		if (run_board_fit.width_of(`${kept}${segment}${ELLIPSIS}`) > columns) break
		kept += segment
	}

	return `${kept}${ELLIPSIS}`
}

// The reason's tail, ` — paused since 01:28 by lane:pause` after it where its holder's lane is paused,
// in this board's local time (joshuafolkken/kit#9182).
function tail_of(reason: BoardRow['reason']): string | undefined {
	const { tail, paused } = reason ?? {}

	if (paused === undefined) return tail

	return `${tail ?? ''} — ${lane_paused_text.paused_text(paused.since_ms, paused.by)}`
}

// The row's reason as it follows the title — what a waiting row waits on there, or why a parked or
// withdrawn row ended — with `cut` columns given up at its end, which then ends on an ellipsis; at
// least the ellipsis is left.
function reason_text(row: BoardRow, cut = 0): string | undefined {
	const text = tail_of(row.reason)

	if (text === undefined || cut === 0) return text

	return columns_cut(text, Math.max(1, run_board_fit.width_of(text) - cut))
}

// The columns a line runs past the pane, for a row whose end it keeps; none for any other row, and none
// for a frame that is not kept within a pane.
function overrun_of(text: string, is_kept: boolean, columns: number | undefined): number {
	if (columns === undefined || !is_kept) return 0

	return Math.max(0, run_board_fit.width_of(text) - columns)
}

// How a row is fitted: whether it keeps its whole line — a row that draws a tail, a held check among
// it (joshuafolkken/kit#4052) — the columns its title cell leads its title with, a ✚ on a row the run
// filed, its head as drawn, kept on one line where the row's head is too wide to assume it fits — a
// lane row's, with its cells (joshuafolkken/kit#3769) — and the columns its section's rows give up
// together, so their titles end in one column.
interface RowFit {
	is_line_kept?: boolean
	lead?: number
	head?: (cut: RowCut) => string
	is_head_kept?: boolean
	shared?: number | undefined
	// A waiting row whose title is padded to the title column all the same — a queued row's, so its
	// path starts where a waiting row's reason does (joshuafolkken/kit#8257).
	is_title_padded?: boolean
	// The title column's width, where a frame draws it other than `TITLE_LIMIT` — the decision rows', as
	// wide as their widest title (joshuafolkken/kit#8590), or wider where the number column is under
	// `NUMBER_BASE` (joshuafolkken/kit#10001).
	limit?: number | undefined
}

// The row drawn whole: its title at its title column, its reason uncut.
function whole_of(fit: RowFit): RowCut {
	return fit.limit === undefined ? WHOLE : { title_limit: fit.limit, reason_cut: 0 }
}

// The columns a row's head runs past the pane at its whole title; none where it is not kept.
function head_overrun(fit: RowFit, columns: number | undefined): number {
	if (fit.head === undefined || fit.is_head_kept !== true) return 0

	return overrun_of(fit.head(whole_of(fit)), true, columns)
}

// The columns the row's title cell takes as drawn: a waiting row's title is not padded unless its fit
// says so, every other row's is padded to the title column.
function is_padded(row: BoardRow, fit: RowFit): boolean {
	return row.state !== 'waiting' || fit.is_title_padded === true
}

function drawn_width(row: BoardRow, fit: RowFit): number {
	const title = (row.title?.length ?? 0) + (fit.lead ?? 0)
	const limit = whole_of(fit).title_limit

	return is_padded(row, fit) ? limit : Math.min(limit, title)
}

// The row's title once it has given up `overrun` columns, never under the floor nor past the columns it
// drew in (joshuafolkken/kit#8590).
function narrowed_limit(row: BoardRow, overrun: number, fit: RowFit): number {
	const drawn = drawn_width(row, fit)

	return Math.min(drawn, Math.max(TITLE_FLOOR, drawn - overrun))
}

// A row's line at a narrowed title with its whole reason, or with the reason's end cut by the columns
// that line still runs past the pane.
function reason_fitted(
	row: BoardRow,
	columns: number | undefined,
	title_limit: number,
	draw: (cut: RowCut) => string,
): string {
	const text = draw({ title_limit, reason_cut: 0 })

	if (keeps_tail(row)) return text

	const reason_cut = overrun_of(text, row.reason !== undefined, columns)

	return reason_cut === 0 ? text : draw({ title_limit, reason_cut })
}

// The columns a row's line runs past the pane at its whole title, where the row has a reason or a
// whole line to keep, or its kept head does.
function row_overrun(
	row: BoardRow,
	columns: number | undefined,
	draw: (cut: RowCut) => string,
	fit: RowFit = {},
): number {
	const line = overrun_of(
		draw(whole_of(fit)),
		fit.is_line_kept === true || row.reason !== undefined,
		columns,
	)

	return Math.max(line, head_overrun(fit, columns))
}

// The columns `fitted` cuts the row's title to, none where it draws the row whole.
function fitted_limit(
	row: BoardRow,
	columns: number | undefined,
	draw: (cut: RowCut) => string,
	fit: RowFit = {},
): number | undefined {
	const overrun = Math.max(row_overrun(row, columns, draw, fit), fit.shared ?? 0)

	return overrun === 0 ? undefined : narrowed_limit(row, overrun, fit)
}

// A row's line as `draw` draws it: whole, or — where it or its section runs past the pane — with its
// title narrowed first and its reason cut after; parked and stopped rows keep their whole tail.
function fitted(
	row: BoardRow,
	columns: number | undefined,
	draw: (cut: RowCut) => string,
	fit: RowFit = {},
): string {
	const title_limit = fitted_limit(row, columns, draw, fit)

	if (title_limit === undefined) return draw(whole_of(fit))

	return reason_fitted(row, columns, title_limit, draw)
}

const run_board_render_title = {
	ELLIPSIS,
	TITLE_LIMIT,
	WHOLE,
	columns_cut,
	fitted,
	fitted_limit,
	reason_text,
	right_aligned,
	row_overrun,
	title_of,
}

export { run_board_render_title, type RowCut, type RowFit }
