import { run_board_earlier_marks } from '#scripts/run/board/run-board-earlier-marks'
import { run_board_faint } from '#scripts/run/board/run-board-faint'
import { run_board_fit, type PlanLine, type YieldStage } from '#scripts/run/board/run-board-fit'
import { run_board_fresh } from '#scripts/run/board/run-board-fresh'
import { run_board_header, type BoardHeader } from '#scripts/run/board/run-board-header'
import { run_board_label_pair } from '#scripts/run/board/run-board-label-pair'
import { run_board_labels } from '#scripts/run/board/run-board-labels'
import type { BoardRow } from '#scripts/run/board/run-board-layout'
import { run_board_priority } from '#scripts/run/board/run-board-priority'
import { run_board_row_key, type KeySection } from '#scripts/run/board/run-board-row-key'
import { run_board_row_yield } from '#scripts/run/board/run-board-row-yield'
import { run_board_single_row } from '#scripts/run/board/run-board-single-row'
import { run_board_render_condition } from './run-board-render-condition'
import { run_board_render_found } from './run-board-render-found'
import { run_board_render_icon } from './run-board-render-icon'
import { run_board_render_lanes, type LaneCells } from './run-board-render-lanes'
import { run_board_render_lead } from './run-board-render-lead'
import { run_board_render_shed } from './run-board-render-shed'
import { run_board_render_tail } from './run-board-render-tail'
import { run_board_render_time } from './run-board-render-time'
import { run_board_render_title, type RowCut, type RowFit } from './run-board-render-title'

// One issue row of the `run:board` screen as a plan line — its lead, title, time, tail and what was
// filed during it, fitted to the pane. The sections that place the rows are `run-board-render.ts`.

const { FILED_KIND_ICONS, KIND_BLANK } = run_board_labels
const { net_of, stops_length, time_of } = run_board_render_time
const { state_icon } = run_board_render_icon
const { NUMBER_BASE, number_text } = run_board_render_lanes
const { indent_of, lead_of: lane_lead_of, running_fresh } = run_board_render_lead
const { ELLIPSIS, fitted, row_overrun, title_of } = run_board_render_title
const { width_of } = run_board_fit
const { shed_fitted } = run_board_render_shed
const UNTITLED: RowCut = { title_limit: 0, reason_cut: 0 }
const { padded } = run_board_fresh
const { faint } = run_board_faint
const { condition_of, tail_of, waits_of } = run_board_render_condition
const GAP = '  '
// The fewest columns a done row's end is cut to before its title gives them up: its minutes and a cut
// start of what follows.
const FOUND_FLOOR = 8
const FILED_LEAD = `${run_board_labels.FILED_RUN_MARK} `

// What every row of one frame is drawn with: the header, how wide the time column is, so a
// `2°05′30″` and a `42″` end in the same column, how wide the bracketed stops after it are, and the
// lane cells after a row's lead where its section draws them.
interface RowFrame {
	header: BoardHeader
	time_width: number
	stops_width: number
	cells?: LaneCells | undefined
	// The columns a row's title is cut to: the title column's, or fewer where a row gives some up.
	title_limit: number
	// The columns cut off the end of a row's reason, where its title alone could not give up enough.
	reason_cut: number
	// The number column's width, one over every section (`run_board_render_lanes.number_column_of`);
	// `NUMBER_BASE`, the width the whole title column goes with, where a frame gives none.
	number_width?: number | undefined
	// The pane's width where the frame is kept within one.
	columns: number | undefined
	// The issues the run filed, whose rows lead their title with ✚.
	filed: ReadonlySet<number>
	// The columns a lane row that draws a tail gives up with every other such row.
	shared?: number | undefined
	// The queued, waiting and done sections draw a condition column this wide after the icon, one width
	// in all three (joshuafolkken/kit#4288, #4292, #7695); `undefined` where a section draws none.
	condition_width?: number | undefined
	// The lanes section draws each row's lead — progress, phase and times — before its cells
	// (`run-board-render-lead.ts`).
	is_lane_row?: boolean | undefined
	// A done row whose title gives up the columns draws what was filed during it whole.
	is_end_kept?: boolean | undefined
	// The cells a lane row's tail gives up past a title cut to nothing (`run-board-render-shed.ts`).
	shed?: number | undefined
	// The section whose key leads each row's text (`run-board-row-key.ts`); none where a section types
	// no row.
	section?: KeySection | undefined
}

// A row drawn before the plan is read has no title yet, and says so.
function row_title(row: BoardRow, header: BoardHeader): string | undefined {
	if (row.title !== undefined || run_board_header.is_plan_read(header)) return row.title

	return ELLIPSIS
}

// A lane row's single run command (joshuafolkken/kit#8993), so each row under `🏠 runs` says what runs
// it; none on a `backlogrun`'s lane or outside the lanes section.
function command_of(row: BoardRow, frame: RowFrame): string | undefined {
	if (frame.is_lane_row !== true) return undefined

	return run_board_single_row.single_name_of(row, frame.header)
}

// A row's command and area (joshuafolkken/kit#8960), each followed by a blank, drawn faint in
// `lead_of`; none without either.
function row_tag(row: BoardRow, frame: RowFrame): string {
	return [command_of(row, frame), row.area]
		.filter((part) => part !== undefined)
		.map((part) => `${part} `)
		.join('')
}

// What leads a row's title: its tag, then ✚ where the run filed it (joshuafolkken/kit#4099).
function title_lead(row: BoardRow, frame: RowFrame): string {
	return `${row_tag(row, frame)}${frame.filed.has(row.number) ? FILED_LEAD : ''}`
}

// A title cut to no column draws no area, title or blank — only ✚ where the run filed the row, which
// no findings line names again (joshuafolkken/kit#8990).
function untitled_text(row: BoardRow, frame: RowFrame): string {
	return frame.filed.has(row.number) ? run_board_labels.FILED_RUN_MARK : ''
}

// The title led by `title_lead` and cut by as many columns, so every column after it stays where an
// unled row has it.
function title_text(row: BoardRow, frame: RowFrame): string {
	if (frame.title_limit <= 0) return untitled_text(row, frame)

	const lead = title_lead(row, frame)
	// `title_of` draws nothing at a limit of 0 or below, so a lead that fills the column keeps the mark.
	const limit = Math.max(1, frame.title_limit - lead.length)

	return `${lead}${title_of(row_title(row, frame.header), limit)}`
}

// The title with its tag drawn faint, as the rest of the row is not; a title cut to no column draws no
// tag to fade.
function tag_faint(row: BoardRow, frame: RowFrame, title: string): string {
	const tag = row_tag(row, frame).trimEnd()

	if (tag === '' || !title.startsWith(tag)) return title

	return `${faint(tag)}${title.slice(tag.length)}`
}

// The columns a row's title takes cut to the frame's title column, its ✚ among them — what a section
// as wide as its widest title is measured by (joshuafolkken/kit#8590).
function title_width(row: BoardRow, frame: RowFrame): number {
	return title_text(row, frame).length
}

// The time padded by its net time to the time column — blanks where a row has none — so the net times
// end in one column, and its bracketed stops padded to the stops column, so what follows starts in one
// (joshuafolkken/kit#7992). A row with nothing after it is trimmed at its end (`row_text`).
function time_text(row: BoardRow, frame: RowFrame): string {
	const { header } = frame
	const time = time_of(row, header.now_ms) ?? ''
	const fresh = running_fresh(row, time, row.status?.started_ms, header)
	const after = Math.max(0, frame.stops_width - stops_length(row, header.now_ms))

	return `${padded(net_of(row, header.now_ms) ?? '', frame.time_width, fresh)}${' '.repeat(after)}`
}

function joined(parts: ReadonlyArray<string | undefined>): string {
	return parts.filter((part) => part !== undefined && part !== '').join(GAP)
}

// What a row draws after its title and time: the issues it waits on, then its reason.
function notes_of(row: BoardRow, frame: RowFrame, reason_cut = 0): Array<string | undefined> {
	const { header } = frame

	return [waits_of(row, header, frame.condition_width), tail_of(row, reason_cut, header)]
}

// A queued row's title is padded to the title column where something follows it, so its path starts
// where a waiting row's reason does (joshuafolkken/kit#8257); a row with no title or nothing after it
// ends where its text does.
function is_title_padded(row: BoardRow, frame: RowFrame): boolean {
	if (frame.section !== 'queued' || (row.title ?? '') === '') return false

	return joined(notes_of(row, frame)) !== ''
}

// The title padded to the title column, then the time; a waiting row's title is not padded but where
// `is_title_padded` says so. A lane row draws its time in its lead, and a decision row none, so what
// to decide follows its title (joshuafolkken/kit#8590).
function timed_parts(row: BoardRow, frame: RowFrame): Array<string> {
	const title = title_text(row, frame)

	if (row.state === 'waiting') {
		return [is_title_padded(row, frame) ? title.padEnd(frame.title_limit) : title]
	}

	if (frame.is_lane_row === true || frame.section === 'decision') {
		return [title.padEnd(frame.title_limit)]
	}

	return [title.padEnd(frame.title_limit), time_text(row, frame)]
}

// A lane row's lead, else the icon and, in a section that draws one, the condition column after it.
function icon_text(row: BoardRow, frame: RowFrame): string {
	const { header } = frame

	if (frame.is_lane_row === true) return lane_lead_of(row, header)

	const icon = running_fresh(row, state_icon(row), row.status?.phase_ms, header)

	const width = frame.condition_width

	return width === undefined ? icon : `${icon} ${condition_of(row, header, width)}`
}

// The priority and the release kind's icons between the number — and its lane cells, where drawn —
// and the title, one space either side; a row with no title ends at its kind, so what follows keeps
// its usual gap. The title is marked once cut and padded, so the mark takes no column it is cut to.
function lead_of(row: BoardRow, frame: RowFrame, title: string): string {
	const { header } = frame
	const kind = row.kind === undefined ? KIND_BLANK : FILED_KIND_ICONS[row.kind]
	const number = number_text(row, frame.cells, header.link, frame.number_width ?? NUMBER_BASE)
	const lead = `${icon_text(row, frame)} ${number} ${run_board_priority.cell_of(row)} ${kind}`

	return title === ''
		? lead
		: `${lead} ${run_board_label_pair.titled(tag_faint(row, frame, title))}`
}

// A row up to its tail — the columns that stay where they are on every row. A waiting row has no time
// to line up, so it ends at its title and what it waits on follows two blanks on.
function head_text(row: BoardRow, frame: RowFrame): string {
	const [title = '', time] = timed_parts(row, frame)
	const lead = lead_of(row, frame, title)

	if (row.state === 'waiting') return lead

	return joined([lead, time])
}

// What a row draws after its title: its tail, an earlier run's row's led by 🧳 — so an earlier run's row
// draws one even where its tail is empty.
function drawn_tail(row: BoardRow, frame: RowFrame): Array<string> {
	const tail = run_board_render_tail.tail_of(row, frame.header, frame.shed)

	return run_board_earlier_marks.earlier_marked(row, tail)
}

// A row up to what was filed during it: its head, then what it draws after its title.
function tailed_head(row: BoardRow, frame: RowFrame): string {
	return joined([head_text(row, frame), ...drawn_tail(row, frame)])
}

// The columns the pane leaves after `head` and its gap, where the frame is kept within one and the
// row's end is not kept whole.
function room_after(indent: string, head: string, frame: RowFrame): number | undefined {
	if (frame.columns === undefined || frame.is_end_kept === true) return undefined

	return frame.columns - width_of(`${indent}${head}${GAP}`)
}

// Every row carries its state's icon, or the icon of what it waits on; a running row ends on its tail
// (`run-board-render-tail.ts`), a done row on what was filed during it (`run-board-render-found.ts`),
// and a row with nothing after its padded columns ends where its text does.
function row_text(indent: string, row: BoardRow, frame: RowFrame): string {
	const head = tailed_head(row, frame)
	const found = run_board_render_found.found_fitted(
		room_after(indent, head, frame),
		row,
		frame.header,
	)

	return `${indent}${joined([head, found, ...notes_of(row, frame, frame.reason_cut)]).trimEnd()}`
}

// A pane narrower than a done row's head leaves its end too few columns to say anything in, so there
// the title gives up the columns instead, as before joshuafolkken/kit#4922.
function is_found_squeezed(indent: string, row: BoardRow, frame: RowFrame): boolean {
	if (run_board_render_found.found_text(row, frame.header) === '') return false

	return (room_after(indent, tailed_head(row, frame), frame) ?? FOUND_FLOOR) < FOUND_FLOOR
}

// A row drawn whole or cut, after its indent; a row that keeps its line keeps its end whole too, its
// title giving up the columns.
function row_draw(
	indent: string,
	row: BoardRow,
	frame: RowFrame,
	fit: RowFit,
): (cut: RowCut) => string {
	const is_end_kept = fit.is_line_kept === true

	return (cut) => row_text(indent, row, { ...frame, ...cut, is_end_kept })
}

// A row drawn with lane cells keeps its head on one line, its title giving up their columns where the
// pane is narrow. A row that draws a tail keeps its whole line, giving up the columns its section's
// rows give up together (joshuafolkken/kit#4226). A done row keeps its title's width and cuts the end of
// what was filed during it instead (`run-board-render-found.ts` found_fitted), unless that end is
// squeezed out.
function row_fit(indent: string, row: BoardRow, frame: RowFrame): RowFit {
	const is_tailed = drawn_tail(row, frame).length > 0

	return {
		is_line_kept: is_tailed || is_found_squeezed(indent, row, frame),
		lead: title_lead(row, frame).length,
		head: (cut) => `${indent}${head_text(row, { ...frame, ...cut })}`,
		is_head_kept: frame.is_lane_row === true,
		shared: is_tailed ? frame.shared : undefined,
		is_title_padded: is_title_padded(row, frame),
		limit: frame.title_limit,
	}
}

// A lane row drawn with its title cut to nothing and `shed` of its tail's cells given up.
function shed_draw(
	indent: string,
	row: BoardRow,
	frame: RowFrame,
	fit: RowFit,
): (shed: number) => string {
	return (shed) => row_draw(indent, row, { ...frame, shed }, fit)(UNTITLED)
}

// A row's line fitted to the pane: its title cut first, then — a lane row's — its tail's cells.
function line_of(indent: string, row: BoardRow, frame: RowFrame): string {
	const fit = row_fit(indent, row, frame)
	const text = fitted(row, frame.columns, row_draw(indent, row, frame, fit), fit)

	if (frame.is_lane_row !== true) return text

	return shed_fitted(text, frame.columns, shed_draw(indent, row, frame, fit))
}

// A plan line that draws one issue row, and one that draws none — a blank, a rule, an epic's own line.
// The row's text is led by its key where the frame keys its rows and its section names one.
function row_line(indent: string, row: BoardRow, frame: RowFrame, stage?: YieldStage): PlanLine {
	const text = line_of(indent, row, frame)
	const section = frame.header.is_keyed === true ? frame.section : undefined

	return {
		text: run_board_row_key.keyed(section, row.number, text),
		row: run_board_row_yield.yield_of(row, stage),
	}
}

// The most columns a lane row that draws a tail runs past the pane, which every such row gives up, so
// their titles end in one column and the tails after them start in one.
function shared_overrun(rows: ReadonlyArray<BoardRow>, frame: RowFrame): number {
	const overruns = rows.map((row) => {
		const fit = row_fit(indent_of(row), row, frame)

		return fit.is_line_kept === true
			? row_overrun(row, frame.columns, row_draw(indent_of(row), row, frame, fit), fit)
			: 0
	})

	return Math.max(0, ...overruns)
}

const run_board_render_row = {
	GAP,
	head_text,
	row_line,
	shared_overrun,
	title_width,
}

export { run_board_render_row }
export type { RowFrame }
