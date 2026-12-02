import { run_board_fit_measure } from './run-board-fit-measure'
import { run_board_fit_order, type HeadStage } from './run-board-fit-order'
import { run_board_fit_piece, type Piece } from './run-board-fit-piece'
import type {
	DetailPart,
	Foldable,
	FrameParts,
	NotesPart,
	PlanLine,
	PlanSection,
} from './run-board-fit-types'
import { run_board_labels } from './run-board-labels'

// A live `run:board` frame kept within the terminal. A frame taller than the pane scrolls the
// alternate screen as it is written, and the header — the lines that say whether the run moves and
// how far it is — is what scrolls off. So the parts below it give way instead, least wanted first
// (joshuafolkken/kit#4099, joshuafolkken/kit#9228): the footer, the legend, each open section's rows
// but the lanes' down to its last `ROW_FLOOR` (`run-board-fit-order.ts`), a section at a time from the
// lowest on screen, each in the order below, the findings' notes from the oldest among them; the empty
// lane seats' reasons from the last; the folded headings holding no row, then those holding rows,
// each from the lowest — the lanes' stays — with their rows counted on the plan's `more N`; the open
// sections' headings drawn with no row (`⌛ queued 0`, a seat-only lanes' without its tallies) from the
// lowest; each open section's rows but the lanes' down to its last `LAST_FLOOR` the same way, a
// section at a time from the lowest; then the rest in this order: the finished and the 🔗 waiting rows
// under the notes, the processes — their details, then the section whole — the rows not yet started,
// the notes from the oldest, the rows waiting on a person's decision but a lane's, the 📈 throughput
// rows, the ⛽ usage gauges, the parked rows, the running rows, then last of all the rows the working
// lanes' — running, paused or waiting on a person, what a person keeps the board open to see
// (`working_lines`) — the headings still left (only to
// keep the thanks: the others and the plan's `more N`, then the lanes') and, last of all, the
// reviewers thanked above the legend. Each stage stops once the
// frame fits, a cut row is counted on the plan's `more N` line — or on its folding section's own last
// line while that section keeps a row (joshuafolkken/kit#4042) — and the order a row is drawn in never
// changes. A line wider than the pane wraps, so each counts by the rows it takes on screen.

const { WORDS } = run_board_labels
const { height_of, heights, width_of } = run_board_fit_measure
const { headed, joined, piece_of } = run_board_fit_piece
const {
	LAST_FLOOR,
	ROW_FLOOR,
	SETTLED_STAGES,
	above_count,
	above_floor,
	empties_yielding,
	folds_by_rows,
	folds_yielding,
	heads_yielding,
	rows_yielding,
	seats_yielding,
	stages_but,
	working_lines,
} = run_board_fit_order
// The column every section's row starts at (joshuafolkken/kit#8257).
const ROW_INDENT_WIDTH = 5
const ROW_INDENT = ' '.repeat(ROW_INDENT_WIDTH)

interface TerminalSize {
	rows: number
	columns: number
}

// A folded part's heading, giving way as one.
interface FoldedHead {
	folded: Foldable
}

// One of the findings' notes, `note` from the oldest shown, giving way as one: each the oldest left.
interface NoteCut {
	note: number
}

// One thing that gives way: a part as a whole, the processes' details, one note, one issue row, a
// folded heading, or the headings left.
type Yielder =
	| FoldedHead
	| NoteCut
	| HeadStage
	| 'thanks'
	| 'processes'
	| 'throughput'
	| 'usage'
	| 'footer'
	| 'legend'
	| 'details'
	| PlanLine

interface Cut extends Record<HeadStage, boolean> {
	thanks: boolean
	processes: boolean
	throughput: boolean
	usage: boolean
	footer: boolean
	legend: boolean
	details: boolean
	notes: number
	rows: ReadonlySet<PlanLine>
	folds: ReadonlySet<Foldable>
}

function plain_more(hidden: number): string {
	return `${ROW_INDENT}${WORDS.more} ${String(hidden)}`
}

function more_lines(hidden: number, line_of = plain_more): Array<string> {
	return hidden > 0 ? [line_of(hidden)] : []
}

// A section that ends on an epic whose children were all cut ends on its last row instead.
function kept_lines(section: PlanSection, cut: ReadonlySet<PlanLine>): Array<string> {
	const kept = section.lines.filter((line) => !cut.has(line))
	const last = kept.findLastIndex((line) => line.row !== undefined)

	return kept.slice(0, last + 1).map((line) => line.text)
}

// A folding section counts its own cut rows while any of its rows is left; with none left it goes,
// and the plan's `more N` counts them.
function is_folding(section: PlanSection, cut: ReadonlySet<PlanLine>): boolean {
	return section.fold !== undefined && kept_lines(section, cut).length > 0
}

// The fold line a folding section ends on while any of its rows is cut.
function fold_lines(section: PlanSection, cut: ReadonlySet<PlanLine>): Array<string> {
	const gone = section.lines.filter((line) => cut.has(line))

	if (!is_folding(section, cut) || gone.length === 0) return []

	return [section.fold?.(gone) ?? '']
}

function section_lines(section: PlanSection, cut: ReadonlySet<PlanLine>): Array<string> {
	if (section.is_folded === true) return [...section.head]

	const kept = kept_lines(section, cut)

	// A section with every line cut goes; one drawn with none keeps its head (joshuafolkken/kit#7281),
	// until it gives way after the folded headings (`folds_of`), as does one with a tail
	// (joshuafolkken/kit#8512) until the thanks need its room.
	if (kept.length === 0 && section.lines.length > 0 && section.tail === undefined) return []

	return [...section.head, ...kept, ...fold_lines(section, cut)]
}

// Whether a section draws any of its rows, open or folded; a head kept with none draws no row, so the
// plan's `more N` never reads as its hidden rows (joshuafolkken/kit#7281).
function draws_row(section: PlanSection, cut: ReadonlySet<PlanLine>): boolean {
	if (section.lines.length === 0) return false

	return section.is_folded === true || kept_lines(section, cut).length > 0
}

// Whether a folded part's heading has given way.
function is_gone(part: Foldable | undefined, cut: Cut): boolean {
	return part !== undefined && cut.folds.has(part)
}

// The sections whose folded heading has not given way.
function shown(sections: ReadonlyArray<PlanSection>, cut: Cut): Array<PlanSection> {
	return sections.filter((section) => !is_gone(section, cut))
}

// The rows held by the folded sections whose heading has given way.
function gone_rows(plan: ReadonlyArray<PlanSection>, cut: Cut): number {
	return plan
		.filter((section) => is_gone(section, cut))
		.reduce((sum, section) => sum + (section.folded_rows ?? 0), 0)
}

// The cut rows no folding section counts, a gone folded heading's rows among them; a seat line is no
// row.
function unfolded(plan: ReadonlyArray<PlanSection>, cut: Cut): number {
	const folding = plan.filter((section) => is_folding(section, cut.rows))
	const folded = new Set(folding.flatMap((section) => section.lines))
	const rows = [...cut.rows].filter((line) => !folded.has(line) && line.is_seat !== true)

	return rows.length + gone_rows(plan, cut)
}

// The notes give way from the oldest shown; with none left the section goes, heading and all. A folded
// one is its heading until that gives way.
function notes_piece(notes: NotesPart, cut: Cut): Piece {
	if (notes.is_folded === true) return piece_of(is_gone(notes, cut) ? [] : notes.head, notes)

	const kept = notes.lines.slice(0, notes.lines.length - cut.notes)

	if (kept.length === 0) return piece_of([])

	return piece_of([...notes.head, ...kept, ...more_lines(notes.hidden + cut.notes, notes.more)])
}

function sections_pieces(
	sections: ReadonlyArray<PlanSection>,
	cut: ReadonlySet<PlanLine>,
): Array<Piece> {
	return sections.map((section) => piece_of(section_lines(section, cut), section))
}

// The processes under their heading, the groups alone once their details are cut.
function detail_piece(part: DetailPart | undefined, is_cut: boolean): Piece {
	if (part === undefined) return piece_of([])

	const kept = part.lines.filter((line) => !is_cut || !line.is_detail)

	return piece_of([...part.head, ...kept.map((line) => line.text)], part)
}

// Whether a part giving way whole is left out: cut whole, or its folded heading given way.
function is_dropped(part: Foldable | undefined, is_cut: boolean, cut: Cut): boolean {
	return is_cut || is_gone(part, cut)
}

// The processes as drawn: their details give way first, then the section whole, before the queued rows;
// a folded one's heading gives way with the other folded ones.
function processes_of(parts: FrameParts, cut: Cut): DetailPart | undefined {
	return is_dropped(parts.processes, cut.processes, cut) ? undefined : parts.processes
}

function sections_of(parts: FrameParts): Array<PlanSection> {
	return [...parts.plan, ...(parts.below ?? [])]
}

// Whether the plan's `more` is led by a blank: it is drawn while no plan section is.
function is_led(plan: ReadonlyArray<Piece>, more: Piece): boolean {
	return more.lines.length > 0 && plan.every((piece) => piece.lines.length === 0)
}

// The plan's sections around the notes, its cut rows counted on one line after its last drawn section —
// under `below` while any of its rows is drawn, else above the processes and the notes, never under the
// notes' own `more` — and under a blank when no section is left above it.
function body_pieces(parts: FrameParts, cut: Cut): Array<Piece> {
	const below = shown(parts.below ?? [], cut)
	const [plan, notes, under] = [
		sections_pieces(shown(parts.plan, cut), cut.rows),
		[detail_piece(processes_of(parts, cut), cut.details), notes_piece(parts.notes, cut)],
		sections_pieces(below, cut.rows),
	]
	const hidden = unfolded(sections_of(parts), cut)
	const more = piece_of(more_lines(hidden, parts.more))

	if (below.some((section) => draws_row(section, cut.rows))) {
		return [...plan, ...notes, ...under, more]
	}

	const lead = is_led(plan, more) ? [piece_of([''])] : []

	return [...lead, ...plan, more, ...notes, ...under]
}

// The throughput rows and the usage gauges give way whole: their rows are no details to drop.
function gauge_pieces(parts: FrameParts, cut: Cut): Array<Piece> {
	const is_throughput_cut = is_dropped(parts.throughput, cut.throughput, cut)
	const is_usage_cut = is_dropped(parts.usage, cut.usage, cut)
	const usage = is_throughput_cut ? (parts.usage_alone ?? parts.usage) : parts.usage
	const kept = [is_throughput_cut ? undefined : parts.throughput, is_usage_cut ? undefined : usage]

	return kept.map((part) => detail_piece(part, false))
}

function compose(parts: FrameParts, cut: Cut): Array<string> {
	return [
		...parts.above,
		...joined(headed([...gauge_pieces(parts, cut), ...body_pieces(parts, cut)], cut)),
		...(cut.thanks ? [] : (parts.thanks ?? [])),
		...(cut.legend ? [] : parts.legend),
		...(cut.footer ? [] : parts.footer),
	]
}

function lines_of(sections: ReadonlyArray<PlanSection> | undefined): Array<PlanLine> {
	return (sections ?? []).flatMap((section) => section.lines)
}

// The folded headings holding no row, the lowest on screen first, then those holding rows, then the
// open sections' headings drawn with no row, the lowest first: each gives way as one, its section left
// out.
function folds_of(parts: FrameParts): Array<FoldedHead> {
	const { throughput, usage, plan, processes, notes, below = [] } = parts
	const drawn = [throughput, usage, ...plan, processes, notes, ...below]
	const folds = folds_by_rows(folds_yielding<Foldable & Pick<PlanSection, 'folded_rows'>>(drawn))
	const heads = [...folds, ...empties_yielding(sections_of(parts))]

	return heads.map((folded) => ({ folded }))
}

// The notes from the oldest shown; those above the findings' floors give way with the open sections'
// rows above theirs (`floor_order`).
function notes_yielding(notes: NotesPart): Array<NoteCut> {
	return notes.lines.map((_, note) => ({ note }))
}

// What gives way after the footer and the legend, in the order it does: the finished and 🔗 waiting
// rows under the notes, the processes — their details, then the section whole — before the queued
// rows, the notes, the rows of the decision stage, the throughput rows, the usage gauges, the rest of
// the rows above them, the working lanes' rows last of all the rows, the headings left where somebody
// is thanked, and the thanks last of all.
function settled_order(parts: FrameParts): Array<Yielder> {
	const [plan, below] = [lines_of(parts.plan), lines_of(parts.below)]
	const notes = notes_yielding(parts.notes)
	const rows = rows_yielding(plan, stages_but(['decision']))
	const working = working_lines(parts.plan)

	return [
		...rows_yielding(below, SETTLED_STAGES),
		'details',
		'processes',
		...rows_yielding(below, stages_but(SETTLED_STAGES)),
		...notes,
		...rows_yielding(plan, ['decision']),
		'throughput',
		'usage',
		...rows.filter((line) => !working.has(line)),
		...rows.filter((line) => working.has(line)),
		...heads_yielding(parts.thanks),
		'thanks',
	]
}

function is_line(item: Yielder): item is PlanLine {
	return typeof item !== 'string' && 'text' in item
}

function is_fold(item: Yielder): item is FoldedHead {
	return typeof item !== 'string' && 'folded' in item
}

function is_note(item: Yielder): item is NoteCut {
	return typeof item !== 'string' && 'note' in item
}

// What each open section but the lanes' gives up before its last `floor`, in the order it gives them
// up, a section at a time from the lowest on screen; the findings' notes at their own place.
function floor_order(
	parts: FrameParts,
	rest: ReadonlyArray<Yielder>,
	floor: number,
): Array<Yielder> {
	const lines = rest.filter(is_line)

	function above_of(sections: ReadonlyArray<PlanSection>): Array<Array<Yielder>> {
		return sections.map((section) => [...above_floor(lines, [section], floor)])
	}

	const notes = rest.filter(is_note)
	const early = notes.slice(0, above_count(notes.length, floor))
	const drawn = [...above_of(parts.plan), early, ...above_of(parts.below ?? [])]

	return drawn.toReversed().flat()
}

// Everything that gives way, in the order it does: the footer and the legend, the open sections' rows
// down to their last `ROW_FLOOR` (`floor_order`), the empty lane seats from the last — an open
// section's rows are kept over them — the folded headings and the open sections' headings drawn with
// no row (`folds_of`), the open sections' rows down to their last `LAST_FLOOR` the same way, then the
// rest in the order it gives way.
function order_of(parts: FrameParts): Array<Yielder> {
	const rest = settled_order(parts)
	const floor = floor_order(parts, rest, ROW_FLOOR)
	const last = floor_order(parts, rest, LAST_FLOOR).filter((item) => !floor.includes(item))
	const early: ReadonlySet<Yielder> = new Set([...floor, ...last])

	return [
		'footer',
		'legend',
		...floor,
		...seats_yielding(lines_of(parts.plan)),
		...folds_of(parts),
		...last,
		...rest.filter((item) => !early.has(item)),
	]
}

// What the first `count` of the order cuts.
function cut_of(order: ReadonlyArray<Yielder>, count: number): Cut {
	const gone = order.slice(0, count)

	return {
		heads: gone.includes('heads'),
		lanes_heads: gone.includes('lanes_heads'),
		thanks: gone.includes('thanks'),
		processes: gone.includes('processes'),
		throughput: gone.includes('throughput'),
		usage: gone.includes('usage'),
		footer: gone.includes('footer'),
		legend: gone.includes('legend'),
		details: gone.includes('details'),
		notes: gone.filter((item) => is_note(item)).length,
		rows: new Set(gone.filter((item) => is_line(item))),
		folds: new Set(gone.filter((item) => is_fold(item)).map((item) => item.folded)),
	}
}

// The leading lines that fit, for a pane too short even for the header: the top is what is kept.
function clamped(lines: ReadonlyArray<string>, size: TerminalSize): Array<string> {
	let used = 0

	return lines.filter((line) => {
		used += height_of(line, size.columns)

		return used <= size.rows
	})
}

// A frame drawn whole, where no terminal bounds it.
function whole(parts: FrameParts): Array<string> {
	return compose(parts, cut_of([], 0))
}

// The frames each longer cut of the order leaves, the uncut whole first.
function frames_of(parts: FrameParts): Array<Array<string>> {
	const order = order_of(parts)
	const counts = Array.from({ length: order.length + 1 }, (_, count) => count)

	return counts.map((count) => compose(parts, cut_of(order, count)))
}

function fit(parts: FrameParts, size: TerminalSize): Array<string> {
	const frames = frames_of(parts)
	const fitting = frames.find((frame) => heights(frame, size.columns) <= size.rows)

	return clamped(fitting ?? frames.at(-1) ?? [], size)
}

const run_board_fit = { ROW_INDENT, fit, height_of, whole, width_of }

export { run_board_fit }
export type { TerminalSize }

export { type YieldStage } from './run-board-fit-order'

export {
	type DetailPart,
	type FrameParts,
	type NotesPart,
	type PlanLine,
	type PlanSection,
	type RowYield,
	type SectionKey,
} from './run-board-fit-types'
