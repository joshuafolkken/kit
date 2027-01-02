import { run_board_fit_cut, type Cut } from './run-board-fit-cut'
import { run_board_fit_measure } from './run-board-fit-measure'
import { run_board_fit_piece, type Piece } from './run-board-fit-piece'
import { run_board_fit_scroll, type ScrollHolder, type ScrollState } from './run-board-fit-scroll'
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
// how far it is — is what scrolls off. So the parts below it give way instead, least wanted first, in
// the order `run-board-fit-cut.ts` sets. Each stage stops once the frame fits, a cut row is counted on
// the plan's `more N` line — or on its folding section's own last line while that section keeps a row
// (joshuafolkken/kit#4042) — and the order a row is drawn in never changes. A line wider than the pane
// wraps, so each counts by the rows it takes on screen.

const { WORDS } = run_board_labels
const { height_of, heights, width_of } = run_board_fit_measure
const { headed, joined, piece_of } = run_board_fit_piece
const { cut_of, order_of, sections_of } = run_board_fit_cut
// The column every section's row starts at (joshuafolkken/kit#8257).
const ROW_INDENT_WIDTH = 5
const ROW_INDENT = ' '.repeat(ROW_INDENT_WIDTH)

interface TerminalSize {
	rows: number
	columns: number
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

	const kept = notes.lines.slice(cut.notes_shift, notes.lines.length - cut.notes + cut.notes_shift)

	if (kept.length === 0) return piece_of([])

	return piece_of([...notes.head, ...kept, ...more_lines(notes.hidden + cut.notes, notes.more)])
}

function sections_pieces(
	sections: ReadonlyArray<PlanSection>,
	cut: ReadonlySet<PlanLine>,
): Array<Piece> {
	return sections.map((section) => piece_of(section_lines(section, cut), section))
}

// A detail part's lines; once its details are cut the rest alone, each as it reads without them.
function detail_lines(part: DetailPart, is_cut: boolean): Array<string> {
	if (!is_cut) return part.lines.map((line) => line.text)

	return part.lines.filter((line) => !line.is_detail).map((line) => line.cut ?? line.text)
}

// The processes under their heading, the groups alone once their details are cut.
function detail_piece(part: DetailPart | undefined, is_cut: boolean): Piece {
	if (part === undefined) return piece_of([])

	return piece_of([...part.head, ...detail_lines(part, is_cut)], part)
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

// The plan's sections with the agents right under the lanes, or first where no lanes are drawn.
function plan_pieces(parts: FrameParts, cut: Cut): Array<Piece> {
	const plan = shown(parts.plan, cut)
	const at = plan.findLastIndex((section) => section.key === 'lanes') + 1
	const agents = is_dropped(parts.agents, cut.agents, cut) ? undefined : parts.agents

	return [
		...sections_pieces(plan.slice(0, at), cut.rows),
		detail_piece(agents, cut.details),
		...sections_pieces(plan.slice(at), cut.rows),
	]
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
		plan_pieces(parts, cut),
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

// The frame `count` rows of the order cut leaves, its sections scrolled as `asked`
// (`run-board-fit-scroll.ts`).
function shifted_frame(
	parts: FrameParts,
	count: number,
	scroll: ScrollHolder,
	asked: ScrollState,
): Array<string> {
	const order = order_of(parts)

	scroll.current = asked

	return compose(parts, run_board_fit_scroll.shifted(parts, order, cut_of(order, count), scroll))
}

// The frame that fits, its sections scrolled as `scroll` asks once the count cut is found. A window
// shifted onto a row that wraps takes more rows, so one more row gives way until the frame fits
// again; none is left to give way past the whole order.
function scrolled(
	parts: FrameParts,
	size: TerminalSize,
	fitting: number,
	scroll: ScrollHolder,
): Array<string> {
	const last = order_of(parts).length
	const asked = scroll.current
	let frame: Array<string> = []

	for (let count = fitting === -1 ? last : fitting; count <= last; count += 1) {
		frame = shifted_frame(parts, count, scroll, asked)
		if (heights(frame, size.columns) <= size.rows) return frame
	}

	return frame
}

function fit(parts: FrameParts, size: TerminalSize, scroll?: ScrollHolder): Array<string> {
	const frames = frames_of(parts)
	const fitting = frames.findIndex((frame) => heights(frame, size.columns) <= size.rows)

	if (scroll !== undefined) return clamped(scrolled(parts, size, fitting, scroll), size)

	return clamped(frames[fitting] ?? frames.at(-1) ?? [], size)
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
