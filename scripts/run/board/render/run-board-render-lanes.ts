import { run_board_earlier_marks } from '#scripts/run/board/run-board-earlier-marks'
import {
	run_board_fit,
	type PlanLine,
	type PlanSection,
	type RowYield,
	type YieldStage,
} from '#scripts/run/board/run-board-fit'
import { run_board_header, type BoardHeader } from '#scripts/run/board/run-board-header'
import { run_board_label_pair } from '#scripts/run/board/run-board-label-pair'
import { run_board_labels } from '#scripts/run/board/run-board-labels'
import type { BoardRow } from '#scripts/run/board/run-board-layout'
import { run_board_row_key } from '#scripts/run/board/run-board-row-key'
import { run_board_seat_lines } from '#scripts/run/board/run-board-seat-lines'
import type { LaneUsages, UsageFigure, UsageScale } from '#scripts/run/board/run-board-usage'
import { run_board_usage_text, type CellLimits } from '#scripts/run/board/run-board-usage-text'
import { run_board_render_lead } from './run-board-render-lead'
import { run_board_render_section, type RuleColumn } from './run-board-render-section'
import { run_board_render_title, type RowCut } from './run-board-render-title'

// The run's own rows' CPU, MEM and CMPRS cells, right after each row's lead and before its number,
// under a rule whose labels stand over them and over the run's time: `── 🧵 lanes ── ⏰ ── 💪 CPU ─
// 🧠 MEM ─ 🤏 CMPRS ───`. The cells start at `USAGE_START`, as the processes rows' do, so the two
// sections' figures stand in one column (joshuafolkken/kit#4292). A running row draws its lane's
// figures; every other row blanks of the same width, so every number and title after them starts in
// one column. Drawn with gauges on a terminal and as figures alone anywhere else. The lanes rule ends on
// the run's tallies and the issue count (`run_board_header.lanes_tail`, joshuafolkken/kit#8514).

const { HEADER_ICONS } = run_board_labels
const { cell_widths, cells_of, lane_limits } = run_board_usage_text
const { ROW_INDENT, columns_rule } = run_board_render_section
const { ELAPSED_START, LANES_LABEL, SINGLE_RUNS_LABEL, USAGE_START, column_offset, lane_label } =
	run_board_render_lead
const { width_of } = run_board_fit
const { TITLE_LIMIT, WHOLE, columns_cut, right_aligned } = run_board_render_title
// The number column's width at which the title column is `TITLE_LIMIT` wide: every column the number
// column takes under it goes to the title column, every column past it comes from there, so a row ends
// at one column whatever its number's digit count (joshuafolkken/kit#10001).
const NUMBER_BASE = 4
const { reasons_of } = run_board_seat_lines
const { keyed } = run_board_row_key
// A seat line's lead up to its icon: as wide as a lane row's indent, progress column and the blank
// after it, the column every section's row starts at.
const SEAT_LEAD = ROW_INDENT
const SEAT_ICON = '💺'
// A seat line ends the lanes section as a lane row does, so the section keeps it; in a short pane it
// gives way apart from the issue rows, the last seat first, once every open section is down to its
// last `ROW_FLOOR` rows and before any of those or any heading (`run-board-fit.ts`), so long before
// every lane row, one waiting on a person included (`lane_stage`).
const SEAT_YIELD: RowYield = { stage: 'running', at_ms: undefined }
const GAUGE = 5
const CELL_GAP = ' '
// What a column needs past its label so the next label still has a rule before it: ` ─`.
const LABEL_TAIL = 2
// Icons Unicode draws as emoji by default, which `string-width` counts two columns wide as a
// terminal draws them: 🛤 and 🗜, text symbols drawn as emoji, overlapped the blank after them.
const COLUMN_LABELS = [
	run_board_label_pair.pair(HEADER_ICONS.cpu, 'CPU'),
	run_board_label_pair.pair(HEADER_ICONS.memory, 'MEM'),
	run_board_label_pair.pair('🤏', 'CMPRS'),
]

// What one frame's lane cells are drawn with.
interface LaneCells {
	usages: LaneUsages
	scale: UsageScale
	// Where each live row's gauges are full — its share of the header's yellow thresholds, counted once a
	// frame.
	limits: CellLimits
	gauge: number
}

// The number column's width and the title column it leaves: as wide as the widest number drawn in any
// section, the title column taking each column under `NUMBER_BASE` and giving up each column past it,
// so a row ends where the rule does whatever its number's digit count (joshuafolkken/kit#9998,
// joshuafolkken/kit#10001).
interface NumberColumn extends RowCut {
	number_width: number
}

// The gauge drawn after each figure — none where the frame is not drawn on a terminal, which draws no
// spinner.
function gauge_of(header: BoardHeader): number {
	return header.spinner === undefined ? 0 : GAUGE
}

// Each column's width: its cell's, widened where its label is wider.
function column_widths(gauge: number): Array<number> {
	return cell_widths(gauge).map((width, index) =>
		Math.max(width, width_of(COLUMN_LABELS[index] ?? '') + LABEL_TAIL),
	)
}

// A figure's cells, each right-aligned in its column — full at `limits` where a lane row passes its
// share, at the whole machine where not.
function column_cells(
	figure: UsageFigure | undefined,
	scale: UsageScale,
	gauge: number,
	limits?: CellLimits,
): string {
	const widths = column_widths(gauge)
	const cells = cells_of(figure, scale, gauge, limits).map(
		(cell, index) => `${' '.repeat(Math.max(0, (widths[index] ?? 0) - width_of(cell)))}${cell}`,
	)

	return cells.join(CELL_GAP)
}

// `undefined` where the frame read no usage, which draws no cells.
function lane_cells_of(header: BoardHeader, rows: ReadonlyArray<BoardRow>): LaneCells | undefined {
	const { usages } = header

	if (usages === undefined) return undefined

	const running = rows.filter((row) => run_board_earlier_marks.is_live(row)).length

	return {
		usages: usages.lanes,
		scale: usages.scale,
		limits: lane_limits(running),
		gauge: gauge_of(header),
	}
}

// The number column every section's rows are drawn with, measured once over all of them.
function number_column_of(rows: ReadonlyArray<Pick<BoardRow, 'number'>>): NumberColumn {
	const number_width = Math.max(1, ...rows.map((row) => String(row.number).length))

	return { ...WHOLE, title_limit: TITLE_LIMIT + NUMBER_BASE - number_width, number_width }
}

// A row's number right-aligned in the number column — where cells are drawn, after them.
function number_text(
	row: BoardRow,
	cells: LaneCells | undefined,
	link: (text: string) => string,
	width: number,
): string {
	const aligned = right_aligned(String(row.number), width, link)

	if (cells === undefined) return aligned

	const figure = run_board_earlier_marks.is_live(row) ? cells.usages.get(row.number) : undefined

	return `${column_cells(figure, cells.scale, cells.gauge, cells.limits)} ${aligned}`
}

// Each column's label, placed at the column its cells start at, the first at `first`.
function label_columns(first: number, gauge: number): Array<RuleColumn> {
	let start = first

	return column_widths(gauge).map((width, index) => {
		const column = { label: COLUMN_LABELS[index] ?? '', start }

		start += width + CELL_GAP.length

		return column
	})
}

// A seat's reason, ending on an ellipsis at the pane's edge where it is wider, so the line keeps one
// line as a lane row's head does.
function seat_reason(lead: string, reason: string, columns: number | undefined): string {
	if (columns === undefined || width_of(`${lead}${reason}`) <= columns) return reason

	return columns_cut(reason, Math.max(1, columns - width_of(lead)))
}

// Each empty seat's reason (`run-board-seat.ts`), its icon in the column a lane row's phase icon
// stands in; a single run launches no lane, so it draws none. A themed frame keys the reason after the
// lead by its uncut words (joshuafolkken/kit#8116), so a seat's line types when its reason is new.
function seat_lines(header: BoardHeader, columns: number | undefined): Array<PlanLine> {
	if (header.run_name !== undefined) return []

	const lead = `${SEAT_LEAD}${SEAT_ICON} `
	const section = header.is_keyed === true ? 'seat' : undefined

	return reasons_of(header).map((reason) => ({
		text: `${lead}${keyed(section, reason, seat_reason(lead, reason, columns))}`,
		row: SEAT_YIELD,
		is_seat: true,
	}))
}

// A section of lane rows under `label`'s rule, ⏰ over the run's time and the usage labels over their
// cells where they are drawn, drawn even without a line.
function section_of(
	lines: Array<PlanLine>,
	label: string,
	cells: LaneCells | undefined,
	header: BoardHeader,
): PlanSection {
	const offset = column_offset(header)
	const elapsed = { label: HEADER_ICONS.elapsed, start: ELAPSED_START + offset }
	const usage = cells === undefined ? [] : label_columns(USAGE_START + offset, cells.gauge)
	const rule = columns_rule(label, [elapsed, ...usage])

	return { head: ['', rule], lines, label, key: 'lanes' }
}

// `section_of`, but none without a line.
function rows_section(
	lines: Array<PlanLine>,
	label: string,
	cells: LaneCells | undefined,
	header: BoardHeader,
): Array<PlanSection> {
	if (lines.length === 0) return []

	return [section_of(lines, label, cells, header)]
}

// How many of `rows` are the single runs' beside the run: none on a single run's own board, whose lanes
// rule is already `🏠 runs`.
function singles_count(header: BoardHeader): number {
	if (header.run_name !== undefined) return 0

	return header.layout?.singles?.length ?? 0
}

// The stage the lanes section gives its row at `index` way in: a lane waiting on a person as a running
// one, where its state alone would give it way with the 🙋 decision rows. Its state's own for every
// other row and for a 🏠 runs row — a single run's, or any on its own board (joshuafolkken/kit#9228).
function lane_stage(row: BoardRow, index: number, header: BoardHeader): YieldStage | undefined {
	const is_single = header.run_name !== undefined || index < singles_count(header)

	return !is_single && row.state === 'human' ? 'running' : undefined
}

// The single runs' rows, the first of `rows` (`run_board_layout.lane_rows`), under one `🏠 runs` rule
// above the run's lanes (joshuafolkken/kit#7524, joshuafolkken/kit#8993); then the run's own rows under
// the lanes rule and the empty seats' reasons. The lanes rule is drawn without a row too, as its tail
// carries the run's tallies (joshuafolkken/kit#8514).
function lanes_section(
	rows: ReadonlyArray<PlanLine>,
	cells: LaneCells | undefined,
	header: BoardHeader,
	columns?: number,
): Array<PlanSection> {
	const count = singles_count(header)
	const lanes = [...rows.slice(count), ...seat_lines(header, columns)]
	const lanes_rule = section_of(lanes, lane_label(header), cells, header)

	return [
		...rows_section(rows.slice(0, count), SINGLE_RUNS_LABEL, cells, header).map((section) => ({
			...section,
			flash_key: 'root',
		})),
		{ ...lanes_rule, tail: run_board_header.lanes_tail(header), flash_key: 'lanes' },
	]
}

const run_board_render_lanes = {
	COLUMN_LABELS,
	LANES_LABEL,
	NUMBER_BASE,
	column_cells,
	label_columns,
	lane_cells_of,
	lane_stage,
	lanes_section,
	number_column_of,
	number_text,
}

export { run_board_render_lanes }
export type { LaneCells, NumberColumn }
