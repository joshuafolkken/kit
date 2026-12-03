// The order a `run:board` frame's issue rows, empty lane seats and left headings give way in a short
// pane (`run-board-fit.ts`): the rows by stage, each stage from its oldest row; the rows above an open
// section's — or the findings' notes' — last `ROW_FLOOR` first, a section at a time from the lowest;
// those last rows only once every empty lane seat, every folded heading — those holding no row first —
// and every open section's heading drawn with no row has gone, the lowest of those headings first; then
// the rows above each one's last `LAST_FLOOR` the same way — the lanes' rows and heading in their own
// place all along.

// The stage an issue row gives way in, the earlier first.
type YieldStage = 'finished' | 'waiting' | 'pending' | 'parked' | 'decision' | 'running'

// The stage a heading left with no row gives way in, the earlier first (`run-board-fit-piece.ts`).
type HeadStage = 'heads' | 'lanes_heads'

// A line that may give way: an issue row with its stage and age, or an empty lane seat's reason.
interface YieldLine {
	row: { stage: YieldStage; at_ms: number | undefined } | undefined
	is_seat?: boolean | undefined
}

interface Indexed<Line> {
	line: Line
	index: number
}

// The stages in the order their rows give way.
const STAGES: ReadonlyArray<YieldStage> = [
	'finished',
	'waiting',
	'pending',
	'parked',
	'decision',
	'running',
]
// The rows under the notes that give way before the processes: the finished and the 🔗 waiting; the
// queued ones after them.
const SETTLED_STAGES: ReadonlyArray<YieldStage> = ['finished', 'waiting']

// The issue rows an open section keeps until every empty lane seat and every folded or empty heading has
// gone: an open section shows more than a folded one says. Then each keeps its last `LAST_FLOOR` until
// every open section is down to it.
const ROW_FLOOR = 3
const LAST_FLOOR = 1

// The stages but `left_out`, in their order.
function stages_but(left_out: ReadonlyArray<YieldStage>): Array<YieldStage> {
	return STAGES.filter((stage) => !left_out.includes(stage))
}

function at_of(entry: Indexed<YieldLine>): number {
	return entry.line.row?.at_ms ?? -Infinity
}

// The oldest first; rows with the same time — the rows not yet started have none — from the plan's end.
function oldest_first(left: Indexed<YieldLine>, right: Indexed<YieldLine>): number {
	const [left_at, right_at] = [at_of(left), at_of(right)]

	if (left_at === right_at) return right.index - left.index

	return left_at < right_at ? -1 : 1
}

function yielding<Line extends YieldLine>(
	rows: ReadonlyArray<Indexed<Line>>,
	stage: YieldStage,
): Array<Line> {
	return rows
		.filter((entry) => entry.line.row?.stage === stage)
		.toSorted(oldest_first)
		.map((entry) => entry.line)
}

// The issue rows among `lines` of `stages`, in the order they give way; a seat line is no issue row.
function rows_yielding<Line extends YieldLine>(
	lines: ReadonlyArray<Line>,
	stages: ReadonlyArray<YieldStage> = STAGES,
): Array<Line> {
	const rows = lines
		.map((line, index) => ({ line, index }))
		.filter((entry) => entry.line.row !== undefined && entry.line.is_seat !== true)

	return stages.flatMap((stage) => yielding(rows, stage))
}

// The empty lane seats' lines, the last drawn first.
function seats_yielding<Line extends YieldLine>(lines: ReadonlyArray<Line>): Array<Line> {
	return lines.filter((line) => line.is_seat === true).toReversed()
}

// The headings left once every row is cut give way for the thanks alone, so for none where nobody is
// thanked: every other one and the plan's `more N` first, then the lanes' (joshuafolkken/kit#9228).
function heads_yielding(thanks: ReadonlyArray<string> | undefined): Array<HeadStage> {
	return thanks === undefined || thanks.length === 0 ? [] : ['heads', 'lanes_heads']
}

// A part that may be keyed: the lanes' stays until the last.
interface Keyed {
	key?: string | undefined
}

// Whether a part stays out of the early cuts, folded or open: the lanes' rows and heading give way
// where they always did, what a person keeps the board open to see.
function is_staying(part: Keyed): boolean {
	return part.key === 'lanes'
}

// The lanes' rows that give way in the running stage — a running or paused lane, and one waiting on a
// person (`run_board_render_lanes.lane_stage`) — which every other row on the board gives way before.
function working_lines<Line extends YieldLine>(
	sections: ReadonlyArray<Keyed & { lines: ReadonlyArray<Line> }>,
): Set<Line> {
	const lines = sections
		.filter((section) => is_staying(section))
		.flatMap((section) => section.lines)

	return new Set(lines.filter((line) => line.row?.stage === 'running' && line.is_seat !== true))
}

// How many of a section's `count` rows it gives up before its last `floor`.
function above_count(count: number, floor = ROW_FLOOR): number {
	return Math.max(0, count - floor)
}

// The rows of `rows`, in the order they give way, that each section but the lanes' gives up before
// its last `floor`.
function above_floor<Line>(
	rows: ReadonlyArray<Line>,
	sections: ReadonlyArray<Keyed & { lines: ReadonlyArray<Line> }>,
	floor = ROW_FLOOR,
): Set<Line> {
	return new Set(
		sections
			.filter((section) => !is_staying(section))
			.flatMap((section) => {
				const own = rows.filter((row) => section.lines.includes(row))

				return own.slice(0, above_count(own.length, floor))
			}),
	)
}

// The folded headings among `parts`, drawn top to bottom, the lowest first; the lanes' stays until the
// headings give way to the thanks (`heads_yielding`).
function folds_yielding<Part extends Keyed & { is_folded?: boolean | undefined }>(
	parts: ReadonlyArray<Part | undefined>,
): Array<Part> {
	return parts
		.filter((part): part is Part => part?.is_folded === true && !is_staying(part))
		.toReversed()
}

// The folded parts that hold no row (`▸ ⌛ queued 0`) first, then those that hold one, each in the
// order given; the findings and the detail parts count none here and hold rows.
function folds_by_rows<Part extends { folded_rows?: number | undefined }>(
	folds: ReadonlyArray<Part>,
): Array<Part> {
	const empty = folds.filter((part) => part.folded_rows === 0)

	return [...empty, ...folds.filter((part) => !empty.includes(part))]
}

// The open sections drawn with no row — none at all (`⌛ queued 0`, joshuafolkken/kit#7281), or the
// lanes' with its empty seats alone, which have gone before — each its heading alone, the lowest first;
// one whose rule carries a tail stays, as the lanes' tallies do (joshuafolkken/kit#8512).
function empties_yielding<
	Part extends {
		lines: ReadonlyArray<YieldLine>
		is_folded?: boolean | undefined
		tail?: string | undefined
	},
>(parts: ReadonlyArray<Part>): Array<Part> {
	return parts
		.filter((part) => part.lines.every((line) => line.is_seat === true))
		.filter((part) => part.is_folded !== true && part.tail === undefined)
		.toReversed()
}

const run_board_fit_order = {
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
}

export { run_board_fit_order }
export type { HeadStage, YieldStage }
