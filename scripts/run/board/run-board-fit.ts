import { run_board_fit_measure } from './run-board-fit-measure'
import { run_board_fit_order, type HeadStage, type YieldStage } from './run-board-fit-order'
import { run_board_fit_piece, type Piece } from './run-board-fit-piece'
import { run_board_labels } from './run-board-labels'

// A live `run:board` frame kept within the terminal. A frame taller than the pane scrolls the
// alternate screen as it is written, and the header — the lines that say whether the run moves and
// how far it is — is what scrolls off. So the parts below it give way instead, least wanted first
// (joshuafolkken/kit#4099, joshuafolkken/kit#9228): the footer, the legend, the finished and the 🔗
// waiting rows under the notes, the processes — their details, then the section whole — the rows not
// yet started, the notes from the oldest, the rows waiting on a person's decision but a lane's, the
// 📈 throughput rows, the ⛽ usage gauges, the empty lane seats' reasons from the last, the parked
// rows, the running rows and a lane's waiting on a person — what a person keeps the board open to
// see — the headings still left (only to keep the thanks: the others and the plan's `more N`, then
// the lanes') and, last of all, the reviewers thanked above the legend. Each stage stops once the
// frame fits, a cut row is counted on the plan's `more N` line — or on its folding section's own last
// line while that section keeps a row (joshuafolkken/kit#4042) — and the order a row is drawn in never
// changes. A line wider than the pane wraps, so each counts by the rows it takes on screen.

const { WORDS } = run_board_labels
const { height_of, heights, width_of } = run_board_fit_measure
const { headed, joined, piece_of } = run_board_fit_piece
const { SETTLED_STAGES, heads_yielding, rows_yielding, seats_yielding, stages_but } =
	run_board_fit_order
// The column every section's row starts at (joshuafolkken/kit#8257).
const ROW_INDENT_WIDTH = 5
const ROW_INDENT = ' '.repeat(ROW_INDENT_WIDTH)

interface TerminalSize {
	rows: number
	columns: number
}

// When a row's stage gives it way: the oldest first, a row with no time before every timed one.
interface RowYield {
	stage: YieldStage
	at_ms: number | undefined
}

// One line of the plan, an issue row with when it gives way; a rule, a blank or an epic's own line none.
interface PlanLine {
	text: string
	row: RowYield | undefined
	// An empty lane seat's reason: it gives way as a row does but is no issue, so no count names it.
	is_seat?: boolean | undefined
}

// A section a person folds and unfolds with one key on a live board (`run-board-fold.ts`).
type SectionKey =
	| 'throughput'
	| 'usage'
	| 'lanes'
	| 'decision'
	| 'processes'
	| 'findings'
	| 'queued'
	| 'waiting'
	| 'done'

// What a foldable part's rule is labeled, and whether a person folded it to its heading alone.
interface Foldable {
	label?: string | undefined
	is_folded?: boolean | undefined
	flash_key?: string | undefined
}

// A plan section drops its heading once none of its rows is left — unless it folds: then its cut rows
// are counted on its own last line, drawn by `fold`, rather than on the plan's `more N`. A folded one
// is its heading alone.
interface PlanSection extends Foldable {
	head: ReadonlyArray<string>
	lines: ReadonlyArray<PlanLine>
	fold?: ((cut: ReadonlyArray<PlanLine>) => string) | undefined
	key?: SectionKey | undefined
	// The priorities among its rows after its count, ` (🔺 2)`, open or folded (joshuafolkken/kit#8511).
	tally?: string | undefined
	// Drawn at the right end of its rule, open or folded (joshuafolkken/kit#8512).
	tail?: string | undefined
}

// The newest notes shown, and how many older ones are already past the section's limit.
interface NotesPart extends Foldable {
	head: ReadonlyArray<string>
	lines: ReadonlyArray<string>
	hidden: number
	// The line counting the hidden notes, as the rows' sections count theirs: `💬 15 more`.
	more?: ((hidden: number) => string) | undefined
}

// A part drawn after `plan` whose lines a group's parts are, `is_detail`, and give way all at once;
// `summary` is what its folded heading says; `tail` is drawn at the right end of its rule. A line's
// `aside` is the trailing note its `text` ends on that may be left off where it would reach a panel;
// its `full` is the gauged text drawn instead where no panel runs beside a gauge-less row
// (joshuafolkken/kit#8695).
interface DetailPart extends Foldable {
	head: ReadonlyArray<string>
	lines: ReadonlyArray<{
		text: string
		is_detail: boolean
		aside?: string | undefined
		full?: string | undefined
	}>
	summary?: string | undefined
	tail?: string | undefined
	// Whether the rule's row runs the lamp panel too, ended short of it (joshuafolkken/kit#8647).
	is_rule_lamped?: boolean | undefined
}

// A frame in its parts, top to bottom: the header above stays. The plan's sections are drawn around
// the notes: `plan` above them, `below` under them; `processes` between the plan and the notes. The
// closes per active hour (`throughput`), then the usage-limit gauges (`usage`), stand right under the
// header.
interface FrameParts {
	above: ReadonlyArray<string>
	more?: ((hidden: number) => string) | undefined
	throughput?: DetailPart | undefined
	usage?: DetailPart | undefined
	// The usage section as drawn where the throughput rows give way: the lamp panel it shares with them
	// left out (run-board-fold.ts, joshuafolkken/kit#8277); usage where none is set.
	usage_alone?: DetailPart | undefined
	plan: ReadonlyArray<PlanSection>
	processes?: DetailPart | undefined
	notes: NotesPart
	below?: ReadonlyArray<PlanSection> | undefined
	// The reviewers thanked, drawn right above the legend; none where nobody is.
	thanks?: ReadonlyArray<string> | undefined
	legend: ReadonlyArray<string>
	footer: ReadonlyArray<string>
	// The column every rule runs on to: where a lane row's full title ends (`run-board-rule-width.ts`).
	rule_width?: number | undefined
	// The pane's width: a rule's tail that would run past it is left out (joshuafolkken/kit#8514).
	columns?: number | undefined
}

// One thing that gives way: a part as a whole, the processes' details, one note (the oldest shown),
// one issue row, or the headings left.
type Yielder =
	| HeadStage
	| 'thanks'
	| 'processes'
	| 'throughput'
	| 'usage'
	| 'footer'
	| 'legend'
	| 'details'
	| 'note'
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
	// as does one with a tail (joshuafolkken/kit#8512): both until the thanks need their room.
	if (kept.length === 0 && section.lines.length > 0 && section.tail === undefined) return []

	return [...section.head, ...kept, ...fold_lines(section, cut)]
}

// Whether a section draws any of its rows, open or folded; a head kept with none draws no row, so the
// plan's `more N` never reads as its hidden rows (joshuafolkken/kit#7281).
function draws_row(section: PlanSection, cut: ReadonlySet<PlanLine>): boolean {
	if (section.lines.length === 0) return false

	return section.is_folded === true || kept_lines(section, cut).length > 0
}

// The cut rows no folding section counts; a seat line is no row.
function unfolded(plan: ReadonlyArray<PlanSection>, cut: ReadonlySet<PlanLine>): number {
	const folding = plan.filter((section) => is_folding(section, cut))
	const folded = new Set(folding.flatMap((section) => section.lines))

	return [...cut].filter((line) => !folded.has(line) && line.is_seat !== true).length
}

// The notes give way from the oldest shown; with none left the section goes, heading and all.
function notes_piece(notes: NotesPart, cut: number): Piece {
	if (notes.is_folded === true) return piece_of(notes.head, notes)

	const kept = notes.lines.slice(0, notes.lines.length - cut)

	if (kept.length === 0) return piece_of([])

	return piece_of([...notes.head, ...kept, ...more_lines(notes.hidden + cut, notes.more)])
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

// The processes as drawn: their details give way first, then the section whole, before the queued rows.
function processes_of(parts: FrameParts, cut: Cut): DetailPart | undefined {
	return cut.processes ? undefined : parts.processes
}

// Whether the plan's `more` is led by a blank: it is drawn while no plan section is.
function is_led(plan: ReadonlyArray<Piece>, more: Piece): boolean {
	return more.lines.length > 0 && plan.every((piece) => piece.lines.length === 0)
}

// The plan's sections around the notes, its cut rows counted on one line after its last drawn section —
// under `below` while any of its rows is drawn, else above the processes and the notes, never under the
// notes' own `more` — and under a blank when no section is left above it.
function body_pieces(parts: FrameParts, cut: Cut): Array<Piece> {
	const below = parts.below ?? []
	const [plan, notes, under] = [
		sections_pieces(parts.plan, cut.rows),
		[detail_piece(processes_of(parts, cut), cut.details), notes_piece(parts.notes, cut.notes)],
		sections_pieces(below, cut.rows),
	]
	const more = piece_of(more_lines(unfolded([...parts.plan, ...below], cut.rows), parts.more))

	if (below.some((section) => draws_row(section, cut.rows))) {
		return [...plan, ...notes, ...under, more]
	}

	const lead = is_led(plan, more) ? [piece_of([''])] : []

	return [...lead, ...plan, more, ...notes, ...under]
}

// The throughput rows and the usage gauges give way whole: their rows are no details to drop.
function gauge_pieces(parts: FrameParts, cut: Cut): Array<Piece> {
	const usage = cut.throughput ? (parts.usage_alone ?? parts.usage) : parts.usage
	const kept = [cut.throughput ? undefined : parts.throughput, cut.usage ? undefined : usage]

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

// Everything that gives way, in the order it does: the finished and 🔗 waiting rows under the notes,
// the processes — their details, then the section whole — before the queued rows, the notes, the
// rows of the decision stage, the throughput rows, the usage gauges, the empty lane seats, the rest
// of the rows above them, the headings left where somebody is thanked, and the thanks last of all.
function order_of(parts: FrameParts): Array<Yielder> {
	const [plan, below] = [lines_of(parts.plan), lines_of(parts.below)]
	const notes = parts.notes.lines.map((): Yielder => 'note')

	return [
		'footer',
		'legend',
		...rows_yielding(below, SETTLED_STAGES),
		'details',
		'processes',
		...rows_yielding(below, stages_but(SETTLED_STAGES)),
		...notes,
		...rows_yielding(plan, ['decision']),
		'throughput',
		'usage',
		...seats_yielding(plan),
		...rows_yielding(plan, stages_but(['decision'])),
		...heads_yielding(parts.thanks),
		'thanks',
	]
}

function is_line(item: Yielder): item is PlanLine {
	return typeof item !== 'string'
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
		notes: gone.filter((item) => item === 'note').length,
		rows: new Set(gone.filter((item) => is_line(item))),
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
export type {
	DetailPart,
	FrameParts,
	NotesPart,
	PlanLine,
	PlanSection,
	RowYield,
	SectionKey,
	TerminalSize,
}

export { type YieldStage } from './run-board-fit-order'
