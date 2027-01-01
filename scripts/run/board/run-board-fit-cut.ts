import { run_board_fit_order, type HeadStage } from './run-board-fit-order'
import type { Foldable, FrameParts, NotesPart, PlanLine, PlanSection } from './run-board-fit-types'

// What a `run:board` frame gives way in a short pane, least wanted first, and what a prefix of that
// order cuts (`run-board-fit.ts` draws it; joshuafolkken/kit#4099, joshuafolkken/kit#9228): the footer,
// the legend, each open section's rows but the lanes' down to its last `ROW_FLOOR`
// (`run-board-fit-order.ts`), a section at a time from the lowest on screen, each in the order below,
// the findings' notes from the oldest among them; the empty lane seats' reasons from the last; the
// folded headings holding no row, then those holding rows, each from the lowest — the lanes' stays —
// with their rows counted on the plan's `more N`; the open sections' headings drawn with no row
// (`⌛ queued 0`, a seat-only lanes' without its tallies) from the lowest; each open section's rows but
// the lanes' down to its last `LAST_FLOOR` the same way, a section at a time from the lowest; then the
// rest in this order: the finished and the 🔗 waiting rows under the notes, the processes — their
// details, and with them the 🤖 agents' under their sessions, then the section whole — the rows not yet
// started, the notes from the oldest, the rows waiting on a person's decision but a lane's, the 📈
// throughput rows, the ⛽ usage gauges, the parked rows, the running rows, the 🤖 agents section whole,
// then last of all the rows the working lanes' — running, paused or waiting on
// a person, what a person keeps the board open to see (`working_lines`) — the headings still left
// (only to keep the thanks: the others and the plan's `more N`, then the lanes') and, last of all, the
// reviewers thanked above the legend.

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
	| 'agents'
	| 'throughput'
	| 'usage'
	| 'footer'
	| 'legend'
	| 'details'
	| PlanLine

interface Cut extends Record<HeadStage, boolean> {
	thanks: boolean
	processes: boolean
	agents: boolean
	throughput: boolean
	usage: boolean
	footer: boolean
	legend: boolean
	details: boolean
	notes: number
	// The newest notes a person scrolled past, as many older ones drawn in their place
	// (`run-board-fit-scroll.ts`).
	notes_shift: number
	rows: ReadonlySet<PlanLine>
	folds: ReadonlySet<Foldable>
}

function sections_of(parts: FrameParts): Array<PlanSection> {
	return [...parts.plan, ...(parts.below ?? [])]
}

function lines_of(sections: ReadonlyArray<PlanSection> = []): Array<PlanLine> {
	return sections.flatMap((section) => section.lines)
}

// The folded headings holding no row, the lowest on screen first, then those holding rows, then the
// open sections' headings drawn with no row, the lowest first: each gives way as one, its section left
// out.
function folds_of(parts: FrameParts): Array<FoldedHead> {
	const { throughput, usage, agents, plan, processes, notes, below = [] } = parts
	const drawn = [throughput, usage, agents, ...plan, processes, notes, ...below]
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
// the rows above them, the 🤖 agents, the working lanes' rows last of all the rows, the headings left where somebody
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
		'agents',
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
		agents: gone.includes('agents'),
		throughput: gone.includes('throughput'),
		usage: gone.includes('usage'),
		footer: gone.includes('footer'),
		legend: gone.includes('legend'),
		details: gone.includes('details'),
		notes: gone.filter((item) => is_note(item)).length,
		notes_shift: 0,
		rows: new Set(gone.filter((item) => is_line(item))),
		folds: new Set(gone.filter((item) => is_fold(item)).map((item) => item.folded)),
	}
}

const run_board_fit_cut = { cut_of, order_of, sections_of }

export { run_board_fit_cut }
export type { Cut }
