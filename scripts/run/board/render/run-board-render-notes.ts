import { issue_cite } from '#scripts/issue/issue-cite'
import { run_board_fit, type NotesPart } from '#scripts/run/board/run-board-fit'
import { run_board_kind } from '#scripts/run/board/run-board-kind'
import { run_board_labels, type Words } from '#scripts/run/board/run-board-labels'
import type { BoardLayout, BoardRow } from '#scripts/run/board/run-board-layout'
import { run_board_layout_rows } from '#scripts/run/board/run-board-layout-rows'
import type { BoardNote } from '#scripts/run/board/run-board-notes'
import { run_board_row_key } from '#scripts/run/board/run-board-row-key'
import { run_board_render_section } from './run-board-render-section'
import { run_board_render_title } from './run-board-render-title'

// The findings section of `run:board`, under the 🙋 decision rows, and the part of the legend that
// names its symbols. A finding is read to the minute, and the legend names only the kinds the section
// draws — the rows' legend's rule — so a section of filed Issues alone is not explained with 💬 and 💤.

const { FILED_KIND_ICONS, KIND_WORDS, NOTES_ICON, NOTE_ICONS, WORDS, minute_of } = run_board_labels
const NOTE_LIMIT = 6
const { ROW_INDENT } = run_board_render_section
const { columns_cut, right_aligned } = run_board_render_title
const { width_of } = run_board_fit
const { keyed } = run_board_row_key
const GAP = '  '
const NUMBER_PLACEHOLDER = '{n}'
// An `owner/repo#N` reference written out in a text.
const QUALIFIED_REFERENCE = /(?<![\w./-])(?<repo>[\w.-]+\/[\w.-]+)#(?<number>\d+)/gu
// The order a full section keeps its lines in, the line a person has to act on first
// (joshuafolkken/kit#4097).
const RANK_ORDER = ['park', 'filed', 'note'] as const

type Link = (reference: string) => string
type Rank = (typeof RANK_ORDER)[number]

// The plan the section is drawn under — none before it is read, where no legend is drawn either —, the
// link its numbers go through, the repository the plan was read for and the pane's width where the
// frame is kept within one.
interface NotesView {
	layout: BoardLayout | undefined
	link: Link
	repo?: string | undefined
	columns?: number | undefined
	is_keyed?: boolean | undefined
}

interface NotesBody {
	lines: Array<string>
	hidden: number
}

interface ItemsView {
	listed: ReadonlySet<number>
	has_legend: boolean
	link: Link
	repo: string | undefined
	columns?: number | undefined
	is_keyed?: boolean | undefined
	// The widest Issue number the section's notes carry, every number column padded to it.
	issue_width?: number | undefined
}

// The icons the legend can name, in its order, each with its word — a filed kind's the rows' own
// (joshuafolkken/kit#3577), so one icon is never named with two words.
const NOTE_LEGEND: ReadonlyArray<readonly [string, keyof Words]> = [
	...run_board_kind.KIND_ORDER.map((kind) => [FILED_KIND_ICONS[kind], KIND_WORDS[kind]] as const),
	[NOTE_ICONS.filed, 'filed'],
	[NOTE_ICONS.park, 'parked'],
	[NOTE_ICONS.note, 'note'],
]

function note_icon(note: BoardNote): string {
	return note.filed_kind === undefined ? NOTE_ICONS[note.kind] : FILED_KIND_ICONS[note.filed_kind]
}

function found_of(note: BoardNote, link: Link): string {
	if (note.found_during === undefined) return ''

	return WORDS.found_during.split(NUMBER_PLACEHOLDER).join(link(note.found_during))
}

// A reference to the board's own repository is drawn as `#N`; another repository's keeps its name.
function unqualified(text: string, repo: string | undefined): string {
	if (repo === undefined) return text

	return text.replaceAll(QUALIFIED_REFERENCE, (whole, named: string, number: string) =>
		named === repo ? issue_cite.plain_for('terminal', number) : whole,
	)
}

function body_of(note: BoardNote, view: ItemsView): string {
	return unqualified(note.text, view.repo)
}

function same(reference: string): string {
	return reference
}

// A line wider than the pane keeps its head whole and ends its text on an ellipsis at the pane's edge
// (joshuafolkken/kit#4384); the cut text's reference is left unlinked, so no hyperlink escape is cut
// in two.
function fitted_line(head: string, note: BoardNote, view: ItemsView): string {
	const { columns } = view
	const line = `${head}${body_of(note, view)}${found_of(note, view.link)}`

	if (columns === undefined || width_of(line) <= columns) return line

	const text = `${body_of(note, view)}${found_of(note, same)}`

	return `${head}${columns_cut(text, Math.max(1, columns - width_of(head)))}`
}

// joshuafolkken/kit#8117: the event a note came from — never its drawn text, which the legend, the
// pane's width and the link change — so a note is typed once, the frame it first shows in.
function id_of(note: BoardNote): string {
	return `${note.kind}:${note.issue ?? ''}:${String(note.at_ms)}`
}

// A note's Issue number right-aligned to the section's widest, blanks where it carries none, so every
// note's text starts in one column (joshuafolkken/kit#8257) and its number ends in one as the other
// sections' do (joshuafolkken/kit#10001); none where no note carries one.
function issue_column(note: BoardNote, view: ItemsView): string | undefined {
	const width = view.issue_width ?? 0

	if (width === 0) return undefined
	if (note.issue === undefined || note.issue === '') return ' '.repeat(width)

	return right_aligned(note.issue, width, view.link)
}

// The widest Issue number among `notes`.
function issue_width_of(notes: ReadonlyArray<BoardNote>): number {
	return Math.max(0, ...notes.map((note) => note.issue?.length ?? 0))
}

// Where the legend names the symbols a note leads with its icon alone; where no legend is drawn it
// keeps the kind's word. Its icon stands in the plan rows' icon column; a keyed line's indent is drawn
// whole, before its key.
function note_text(note: BoardNote, view: ItemsView): string {
	const kind = view.has_legend ? undefined : WORDS[note.kind]
	const lead = [note_icon(note), minute_of(note.at_ms), issue_column(note, view), kind]
		.filter((part) => part !== undefined)
		.join(' ')
	const section = view.is_keyed === true ? 'note' : undefined
	const head = keyed(section, id_of(note), lead + GAP)

	return fitted_line(`${ROW_INDENT}${head}`, note, view)
}

function rank_index(rank: Rank): number {
	return RANK_ORDER.indexOf(rank)
}

// A filed Issue the plan draws a row for (`listed`, the rows' numbers) would name its title twice, so
// its row leads the title with ✚ instead (joshuafolkken/kit#4099).
function is_listed(note: BoardNote, listed: ReadonlySet<number>): boolean {
	return note.kind === 'filed' && listed.has(Number(note.issue))
}

function listed_of(rows: ReadonlyArray<BoardRow>): Set<number> {
	return new Set(rows.map((row) => row.number))
}

function rest_of(notes: ReadonlyArray<BoardNote>, listed: ReadonlySet<number>): Array<BoardNote> {
	return notes.filter((note) => !is_listed(note, listed))
}

function by_rank(left: BoardNote, right: BoardNote): number {
	return rank_index(left.kind) - rank_index(right.kind) || right.at_ms - left.at_ms
}

// Every note the section can draw, in the order it keeps them: by rank, then newest first.
function ranked_of(notes: ReadonlyArray<BoardNote>, listed: ReadonlySet<number>): Array<BoardNote> {
	return rest_of(notes, listed).toSorted(by_rank)
}

// The first few by rank, so the section never pushes the plan off the screen, and how many more there
// are; the frame counts the rest together with any it cuts to fit, from the bottom, so the lowest rank
// gives way first. Their numbers go through the board's
// `header.link`, so they open their GitHub issue as the plan's rows do.
function note_lines(notes: ReadonlyArray<BoardNote>, view: NotesView): NotesBody {
	const { layout, link, repo, columns, is_keyed } = view
	const has_legend = layout !== undefined
	const listed = listed_of(has_legend ? run_board_layout_rows.rows_of(layout) : [])
	const ranked = ranked_of(notes, listed)
	const shown = ranked.slice(0, NOTE_LIMIT)
	// Measured over the drawn notes alone, so a hidden note's number never widens the column.
	const issue_width = issue_width_of(shown)
	const item_view = { listed, has_legend, link, repo, columns, is_keyed, issue_width }
	const lines = shown.map((note) => note_text(note, item_view))

	return { lines, hidden: ranked.length - lines.length }
}

// The findings under a rule, led by 📌 where a legend names it and by its word where none does, and how
// many more there are, so the section never pushes the plan off the screen; its rule counts them all.
function notes_part(notes: ReadonlyArray<BoardNote>, view: NotesView): NotesPart {
	const body = note_lines(notes, view)
	const label = view.layout === undefined ? WORDS.notes : `${NOTES_ICON} ${WORDS.notes}`
	const { counted, heading_lines, more_line } = run_board_render_section
	const head = heading_lines(counted(label, body.lines.length + body.hidden))

	return { head, label, ...body, more: (hidden) => more_line(NOTE_ICONS.note, hidden) }
}

// Each kind a drawn line leads with — one the rows' legend already names (`named`) is not named twice.
// 📌 is left to the section's own `📌 findings` heading.
function notes_legend(
	notes: ReadonlyArray<BoardNote>,
	named: ReadonlySet<string>,
	rows: ReadonlyArray<BoardRow>,
): Array<string> {
	const shown = ranked_of(notes, listed_of(rows)).slice(0, NOTE_LIMIT)
	const drawn = new Set(shown.map((note) => note_icon(note)))

	return NOTE_LEGEND.filter(([icon]) => drawn.has(icon) && !named.has(icon)).map(
		([icon, word]) => `${icon} ${WORDS[word]}`,
	)
}

const run_board_render_notes = { NOTE_LIMIT, id_of, notes_legend, notes_part }

export { run_board_render_notes, type NotesView }
