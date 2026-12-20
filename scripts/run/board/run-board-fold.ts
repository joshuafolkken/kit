import { run_board_render_section } from './render/run-board-render-section'
import { run_board_cut_styled } from './run-board-cut-styled'
import {
	run_board_fit,
	type DetailPart,
	type FrameParts,
	type NotesPart,
	type PlanSection,
	type SectionKey,
	type TerminalSize,
} from './run-board-fit'
import type { ScrollHolder } from './run-board-fit-scroll'
import { run_board_hit_mark } from './run-board-hit-mark'
import { run_board_label_pair } from './run-board-label-pair'
import { run_board_lamps, type PanelSpan } from './run-board-lamps'
import { run_board_pinned_footer } from './run-board-pinned-footer'
import { run_board_spot } from './run-board-spot'
import type { BoardPorts } from './run-board-state'

// A live `run:board`'s sections folded and unfolded by one key each (joshuafolkken/kit#4172): every
// section starts as the last board left it, and what a person folds is saved to `~/.claude/josh/board.json`
// (`$CLAUDE_CONFIG_DIR` in its place) on every fold (`run-board-fold-store.ts`, joshuafolkken/kit#7213).
// A folded section is its heading alone, led by ▸ and saying what it holds, and the rows it gave up go
// to the other sections before `run-board-fit.ts` cuts anything; an unfolded one's heading is led by ▾.

const { folded_head, lone_head, open_head, row_count, widened } = run_board_render_section
const SECTION_KEYS: ReadonlyMap<string, SectionKey> = new Map([
	['t', 'throughput'],
	['u', 'usage'],
	['l', 'lanes'],
	['h', 'decision'],
	['p', 'processes'],
	['f', 'findings'],
	['q', 'queued'],
	['w', 'waiting'],
	['d', 'done'],
])
const ALL_KEY = 'a'
// Flips the board's sound on and off (`run-board-keys.ts`); named here so the key line lists it.
const SOUND_KEY = 's'
const SECTIONS: ReadonlyArray<SectionKey> = [...SECTION_KEYS.values()]
const KEY_OF_SECTION: ReadonlyMap<SectionKey, string> = new Map(
	Array.from(SECTION_KEYS, ([key, section]) => [section, key] as const),
)
const { HEAD_MARKS } = run_board_label_pair
const OPEN_MARK = HEAD_MARKS.open
// The section the arrows scroll has its mark drawn as the larger triangle (`run-board-label-pair.ts`).
const ACTIVE_MARKS: ReadonlyMap<string, string> = new Map([
	[HEAD_MARKS.open, HEAD_MARKS.open_active],
	[HEAD_MARKS.folded, HEAD_MARKS.folded_active],
])
const SOUND_ITEM = `${SOUND_KEY}: sound`
const SCROLL_ITEM = '↑↓/wheel: scroll'

// The key line with its sound item drawn as `sound`.
function keys_line(sound: string): string {
	const fold = `${[...SECTION_KEYS.keys()].join(' ')}: fold`

	return ` ${fold} · ${ALL_KEY}: all · ${SCROLL_ITEM} · ${sound} · Ctrl-C: quit`
}

// The section a key folds, none for any other key: a click's action names its head so
// (`run-board-mouse.ts`).
function section_of(key: string): SectionKey | undefined {
	return SECTION_KEYS.get(key)
}

const KEYS_LINE = keys_line(SOUND_ITEM)

// What a board's footer names under its frame: the keys where a person folds, `s: sound` marked for a
// click as `s` where the board reads clicks (joshuafolkken/kit#9198); none where nothing is folded.
function keys_of(ports: Pick<BoardPorts, 'folded' | 'hits'>): Array<string> {
	if (ports.folded === undefined) return []

	if (ports.hits === undefined) return [KEYS_LINE]

	return [keys_line(run_board_hit_mark.marked(SOUND_KEY, SOUND_ITEM))]
}

// The live terminal a frame is kept within, the footer the frame ends on and gives way first, and the
// sections a person folded; none for a frame that is not redrawn in place, which is drawn as it was.
// `pinned_footer` is drawn in place of the legend and the footer and never gives way
// (`run-board-pinned-footer.ts`).
interface FrameBounds {
	size?: TerminalSize | undefined
	footer?: ReadonlyArray<string> | undefined
	folded?: ReadonlySet<SectionKey> | undefined
	pinned_footer?: ReadonlyArray<string> | undefined
	// Whether a click is read off the frame, its heads then marked (joshuafolkken/kit#9191).
	is_clickable?: boolean | undefined
	// The sections a person scrolled, the active one's head marked (`run-board-fit-scroll.ts`).
	scroll?: ScrollHolder | undefined
}

// The sections a person folded, whether their heads are marked for a click, and the section last
// wheeled or clicked, its head marked as the one the arrows scroll.
interface Fold {
	folded: ReadonlySet<SectionKey>
	is_clickable: boolean
	active?: SectionKey | undefined
}

// A part's title and the section key that folds it.
interface Heading {
	label: string
	key: SectionKey
}

interface Headed {
	head: ReadonlyArray<string>
	lines: ReadonlyArray<unknown>
	is_folded?: boolean | undefined
	tail?: string | undefined
}

function flipped(folded: ReadonlySet<SectionKey>, section: SectionKey): ReadonlySet<SectionKey> {
	const rest = [...folded].filter((key) => key !== section)

	return new Set(folded.has(section) ? rest : [...rest, section])
}

// What a key leaves folded: `a` folds every section, or unfolds them all once every one is folded; a key
// that names no section leaves it as it was.
function toggled(folded: ReadonlySet<SectionKey>, key: string): ReadonlySet<SectionKey> {
	if (key === ALL_KEY) return new Set(folded.size === SECTIONS.length ? [] : SECTIONS)

	const section = SECTION_KEYS.get(key)

	return section === undefined ? folded : flipped(folded, section)
}

// The heading with its last line's mark and title a click folds as `key`'s key does
// (joshuafolkken/kit#9191); every ▾ and ▸ head ends on that line, led by them.
function clickable(head: ReadonlyArray<string>, at: Heading): Array<string> {
	const last = head.at(-1) ?? ''
	const title = `${OPEN_MARK} ${at.label}`.length
	const marked = run_board_hit_mark.marked(KEY_OF_SECTION.get(at.key) ?? '', last.slice(0, title))

	return [...head.slice(0, -1), `${marked}${last.slice(title)}`]
}

// The heading of the section the arrows scroll, its ▾ or ▸ drawn as the larger ▼ or ▶.
function activated(head: ReadonlyArray<string>): Array<string> {
	const last = head.at(-1) ?? ''
	const mark = ACTIVE_MARKS.get(last.slice(0, 1))

	return mark === undefined ? [...head] : [...head.slice(0, -1), `${mark}${last.slice(1)}`]
}

// A part's heading: ▾ while it is open, empty when nothing is under it, its one ▸ line saying
// `summary` once it is folded; the active section's ▼ or ▶.
function headed<Part extends Headed>(part: Part, at: Heading, fold: Fold, summary?: string): Part {
	const drawn =
		summary === undefined ? open_head(part.head, at.label) : folded_head(at.label, summary)
	const head = fold.active === at.key ? activated(drawn) : drawn
	const shown = fold.is_clickable ? clickable(head, at) : head

	if (summary === undefined) return { ...part, head: shown, is_empty: part.lines.length === 0 }

	return { ...part, head: shown, is_folded: true }
}

// A folded section counts its rows, the priorities among them after the count.
function fold_section(section: PlanSection, fold: Fold): PlanSection {
	const { key, label } = section

	if (label === undefined) return section
	if (key === undefined) return { ...section, head: lone_head(section.head, label) }
	if (!fold.folded.has(key)) return headed(section, { label, key }, fold)

	const folded_rows = row_count(section.lines)
	const summary = `${String(folded_rows)}${section.tally ?? ''}`

	return { ...headed(section, { label, key }, fold, summary), lines: [], folded_rows }
}

// The findings count every one there is, the ones past the section's limit too; with none there is no
// section to fold.
function fold_notes(notes: NotesPart, fold: Fold): NotesPart {
	const { label } = notes

	if (label === undefined || notes.lines.length === 0) return notes
	const at: Heading = { label, key: 'findings' }

	if (!fold.folded.has('findings')) return headed(notes, at, fold)

	const count = String(notes.lines.length + notes.hidden)

	return { ...headed(notes, at, fold, count), lines: [], hidden: 0 }
}

// A folded detail part says its summary: the processes each group's totals, the usage gauges each
// provider's percents, the throughput each row's closes per hour.
function fold_detail(
	part: DetailPart | undefined,
	fold: Fold,
	key: SectionKey,
): DetailPart | undefined {
	if (part?.label === undefined) return part
	const at: Heading = { label: part.label, key }

	if (!fold.folded.has(key)) return headed(part, at, fold)

	return { ...headed(part, at, fold, part.summary ?? ''), lines: [] }
}

// The parts folded as `folded` says, their heads marked for a click where one is read.
function fold_parts(
	parts: FrameParts,
	folded: ReadonlySet<SectionKey>,
	is_clickable = false,
	active?: SectionKey | undefined,
): FrameParts {
	const fold: Fold = { folded, is_clickable, active }

	return {
		...parts,
		throughput: fold_detail(parts.throughput, fold, 'throughput'),
		usage: fold_detail(parts.usage, fold, 'usage'),
		plan: parts.plan.map((section) => fold_section(section, fold)),
		below: parts.below?.map((section) => fold_section(section, fold)),
		processes: fold_detail(parts.processes, fold, 'processes'),
		notes: fold_notes(parts.notes, fold),
	}
}

// How far a rule runs: on to `width`, its tail kept within the pane's `columns`.
interface Reach {
	width: number
	columns?: number | undefined
}

function widened_part<Part extends Headed>(part: Part, reach: Reach): Part {
	return { ...part, head: widened(part.head, reach.width, part.tail, reach.columns) }
}

function widened_detail(part: DetailPart | undefined, reach: Reach): DetailPart | undefined {
	return part === undefined ? undefined : widened_part(part, reach)
}

// Every rule run on to the lane rows' title column, folded or open (joshuafolkken/kit#5520).
function widened_parts(parts: FrameParts): FrameParts {
	const { rule_width: width, columns } = parts

	if (width === undefined) return parts

	const reach = { width, columns }

	return {
		...parts,
		throughput: widened_detail(parts.throughput, reach),
		usage: widened_detail(parts.usage, reach),
		plan: parts.plan.map((section) => widened_part(section, reach)),
		below: parts.below?.map((section) => widened_part(section, reach)),
		processes: widened_detail(parts.processes, reach),
		notes: widened_part(parts.notes, reach),
	}
}

// No panel: every panel started is dropped.
const NO_PANEL: PanelSpan = { start: 0, end: 0 }
const { LAMP_START } = run_board_spot
// A cut row's last column and the blank after it, before the panel's start.
const CUT_GAP = 2

// Every panel starts where the throughput rows' does and runs on to the end of the throughput rule, its
// head's widest line (joshuafolkken/kit#8236, joshuafolkken/kit#8277); none where no throughput row starts
// one — a folded or missing section.
function panel_span(throughput: DetailPart | undefined): PanelSpan {
	if (throughput === undefined) return NO_PANEL
	const end = Math.max(...throughput.head.map((line) => run_board_fit.width_of(line)))
	const starts = throughput.lines.map((line) => run_board_lamps.start_column(line.text))
	const start = starts.find((column) => column !== undefined)

	return start === undefined ? NO_PANEL : { start, end }
}

type DetailLine = DetailPart['lines'][number]

// The usage part as its panels are run, and the span its rows run them to.
interface RowsFit {
	usage: DetailPart
	rows: PanelSpan
}

function is_line_clear(line: DetailLine, span: PanelSpan): boolean {
	const column = run_board_lamps.start_column(line.text)

	return column === undefined || column < span.start
}

// A line reaching the panel's start with the trailing note its text ends on left off; one clear of it
// keeps its note.
function without_aside(line: DetailLine, span: PanelSpan): DetailLine {
	const { text, aside } = line
	const index = aside === undefined ? -1 : text.lastIndexOf(aside)
	if (aside === undefined || index === -1 || is_line_clear(line, span)) return line

	return { ...line, text: `${text.slice(0, index)}${text.slice(index + aside.length)}` }
}

// A line reaching the panel's start still, cut a blank short of it with its panel's start kept: the
// panel is always kept beside the usage rows (joshuafolkken/kit#8695). The marker's color escapes hold
// no blank, so the last blank before it is the gap, and the marker is kept with its escapes whole.
function cut_line(line: DetailLine, span: PanelSpan): DetailLine {
	const { text } = line
	if (is_line_clear(line, span)) return line

	const gap = text.lastIndexOf(' ', text.indexOf(LAMP_START))
	const before = run_board_cut_styled.cut_styled(text.slice(0, gap), span.start - CUT_GAP)

	return { ...line, text: `${before}${text.slice(gap)}` }
}

// A usage part with no panel beside it — a folded throughput, or no room — draws each row's gauged text
// where it carries one (joshuafolkken/kit#8695).
function gauged(usage: DetailPart): DetailPart {
	return { ...usage, lines: usage.lines.map((line) => ({ ...line, text: line.full ?? line.text })) }
}

// The usage rows run their panels on every row: where one's text reaches the panel's start, the
// reaching rows' asides — a stale reading's age — are left off first (joshuafolkken/kit#8644), then a
// row reaching it still is cut (joshuafolkken/kit#8695); none where the span has no room for a panel.
function rows_fit(usage: DetailPart, span: PanelSpan): RowsFit {
	if (run_board_lamps.count_of(span.end - span.start) === 0) {
		return { usage: gauged(usage), rows: NO_PANEL }
	}

	const lines = usage.lines.map((line) => cut_line(without_aside(line, span), span))

	return { usage: { ...usage, lines }, rows: span }
}

// The usage rule's row started as a panel row where the panel rains and the rows under it run theirs
// (joshuafolkken/kit#8647); a folded usage, or rows with no panel, keep the rule whole.
function is_rule_rained(part: DetailPart, rows: PanelSpan): boolean {
	return part.is_rule_lamped === true && part.is_folded !== true && rows !== NO_PANEL
}

function rule_lamped(part: DetailPart, rows: PanelSpan): DetailPart {
	const rule = part.head.at(-1)
	if (rule === undefined || !is_rule_rained(part, rows)) return part

	return {
		...part,
		head: [...part.head.slice(0, -1), run_board_lamps.rule_started(rule, rows.start)],
	}
}

function lamped(
	whole: DetailPart | undefined,
	span: PanelSpan,
	rows = span,
): DetailPart | undefined {
	if (whole === undefined) return undefined
	const part = rule_lamped(whole, rows)
	const head = part.head.map((line) => run_board_lamps.expanded(line, span))
	const lines = part.lines.map((line) => ({
		...line,
		text: run_board_lamps.expanded(line.text, rows),
	}))

	return { ...part, head, lines }
}

function lamped_parts(parts: FrameParts): FrameParts {
	const { throughput, usage } = parts
	const span = panel_span(throughput)
	const fit = usage === undefined ? undefined : rows_fit(usage, span)

	return {
		...parts,
		throughput: lamped(throughput, span),
		usage: lamped(fit?.usage, span, fit?.rows),
		usage_alone: lamped(usage === undefined ? undefined : gauged(usage), NO_PANEL),
	}
}

// A live frame is kept within its terminal, folded as a person folded it; any other is drawn whole.
function bounded(parts: FrameParts, bounds: FrameBounds): Array<string> {
	const { folded, is_clickable = false, scroll } = bounds
	const active = scroll?.current.active
	const ruled = widened_parts(
		folded === undefined ? parts : fold_parts(parts, folded, is_clickable, active),
	)

	return run_board_pinned_footer.fitted(lamped_parts(ruled), bounds)
}

const run_board_fold = {
	KEYS_LINE,
	SECTIONS,
	SOUND_KEY,
	bounded,
	fold_parts,
	keys_of,
	section_of,
	toggled,
}

export { run_board_fold }
export type { FrameBounds }
