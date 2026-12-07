import { run_board_render_notes } from './render/run-board-render-notes'
import { run_board_header, type BoardHeader } from './run-board-header'
import { run_board_header_notice } from './run-board-header-notice'
import { run_board_header_parts } from './run-board-header-parts'
import type { BoardLayout, BoardRow } from './run-board-layout'
import { run_board_layout_rows } from './run-board-layout-rows'
import type { BoardNote } from './run-board-notes'
import { run_board_row_key, type KeySection } from './run-board-row-key'
import { run_board_seat_lines } from './run-board-seat-lines'

// joshuafolkken/kit#8003: the issue rows of each keyed section, as the frame draws them
// (`run-board-render.ts`), and every one of their keys — drawn or not, so a row a fold or the pane's fit
// hid is not new when it shows again.

// The sections drawn faint while the plan drawn is a saved one (joshuafolkken/kit#8219).
const FAINT_SECTIONS: ReadonlySet<KeySection> = new Set(['decision', 'queued', 'waiting'])

// The done section's rows: the run's own rows that finished.
function done_rows(layout: BoardLayout): Array<BoardRow> {
	return layout.active.filter((row) => run_board_layout_rows.is_finished(row.state))
}

function sections_of(layout: BoardLayout): Array<[KeySection, ReadonlyArray<BoardRow>]> {
	return [
		['lanes', run_board_layout_rows.lanes_drawn(layout)],
		['decision', run_board_layout_rows.people_of(layout)],
		['queued', run_board_layout_rows.queued_rows(layout)],
		['waiting', layout.unreached],
		['done', done_rows(layout)],
	]
}

// The key of every row the layout puts in a keyed section; none before a layout is read.
function keys_of(layout: BoardLayout | undefined): Set<string> {
	if (layout === undefined) return new Set()

	return new Set(
		sections_of(layout).flatMap(([section, rows]) =>
			rows.map((row) => run_board_row_key.key_of(section, row.number)),
		),
	)
}

// joshuafolkken/kit#8115: the key of every queued epic's 📁 line, folded or not.
function epic_keys_of(layout: BoardLayout | undefined): Array<string> {
	if (layout === undefined) return []

	return layout.queued
		.filter((entry) => entry.kind === 'epic')
		.map((entry) => run_board_row_key.key_of('epic', entry.epic))
}

// joshuafolkken/kit#8116: the key of every empty seat's 💺 line, by its uncut reason.
function seat_keys_of(header: BoardHeader): Array<string> {
	return run_board_seat_lines
		.reasons_of(header)
		.map((reason) => run_board_row_key.key_of('seat', reason))
}

// joshuafolkken/kit#8117: the key of every note the frame was drawn from, past the section's limit or
// the pane's fit or not.
function note_keys_of(notes: ReadonlyArray<BoardNote>): Array<string> {
	return notes.map((note) => run_board_row_key.key_of('note', run_board_render_notes.id_of(note)))
}

// Every key the board knows this frame — its rows', its epics', its seats', its notes' and the header's
// now line's and last notice's — so a line is typed only when its key is new. A keyed line a later Issue
// adds puts its keys here.
function known_of(header: BoardHeader, notes: ReadonlyArray<BoardNote>): Set<string> {
	const known = keys_of(header.layout)
	const header_keys = [
		run_board_header.now_key(header),
		run_board_header_notice.key_of(header),
		run_board_header_parts.plan_key(header),
	]
	const keys = [...epic_keys_of(header.layout), ...seat_keys_of(header), ...note_keys_of(notes)]

	for (const key of keys) known.add(key)
	for (const key of header_keys) if (key !== undefined) known.add(key)

	return known
}

// joshuafolkken/kit#8457: the keys a frame drawn from a saved plan draws faint — the decision, queued
// and waiting rows (`run-board-render.ts`) and the header's progress line — none on a live frame.
function faint_keys_of(header: BoardHeader): Set<string> | undefined {
	const { layout } = header

	if (layout === undefined || header.plan_saved_ms === undefined) return undefined

	const rows = sections_of(layout).filter(([section]) => FAINT_SECTIONS.has(section))
	const keys = rows.flatMap(([section, drawn]) =>
		drawn.map((row) => run_board_row_key.key_of(section, row.number)),
	)
	const plan = run_board_header_parts.plan_key(header)
	const epics = epic_keys_of(layout)

	return new Set(plan === undefined ? [...keys, ...epics] : [...keys, ...epics, plan])
}

const run_board_row_sections = { done_rows, faint_keys_of, keys_of, known_of }

export { run_board_row_sections }
