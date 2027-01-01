import type { YieldStage } from './run-board-fit-order'

// The parts a `run:board` frame is fitted from (`run-board-fit.ts`), which the board's modules build.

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
	| 'agents'
	| 'decision'
	| 'processes'
	| 'findings'
	| 'queued'
	| 'waiting'
	| 'done'

// What a foldable part's rule is labeled, whether a person folded it to its heading alone, and whether
// it is open with nothing under its heading — spaced as a folded one is (`run-board-fit-piece.ts`).
interface Foldable {
	label?: string | undefined
	is_folded?: boolean | undefined
	is_empty?: boolean | undefined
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
	// The issue rows a folded section holds, counted on the plan's `more N` once its heading gives way.
	folded_rows?: number | undefined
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
// (joshuafolkken/kit#8695); its `cut` is the text drawn instead once the details are cut.
interface DetailPart extends Foldable {
	head: ReadonlyArray<string>
	lines: ReadonlyArray<{
		text: string
		is_detail: boolean
		cut?: string | undefined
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
	// The sessions at work and their agents, drawn right under the plan's lanes.
	agents?: DetailPart | undefined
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

export type {
	DetailPart,
	Foldable,
	FrameParts,
	NotesPart,
	PlanLine,
	PlanSection,
	RowYield,
	SectionKey,
}
