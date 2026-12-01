import { run_board_labels } from './run-board-labels'
import {
	run_board_layout,
	type BoardLayout,
	type BoardRow,
	type QueuedEntry,
	type RowRead,
	type SingleRow,
} from './run-board-layout'
import type { LocalRead } from './run-board-read'
import type { EndedRoot, RootRun } from './run-board-single'
import { run_board_single_row } from './run-board-single-row'
import { run_board_status, type ItemStatus } from './run-board-status'

// The single runs beside a carried run, the root checkout's and each lane worktree's
// (joshuafolkken/kit#8993). A running one is drawn under `🏠 runs` above the lanes (joshuafolkken/kit#7524), its row read off its own span's events and kept out of `active`, so the
// header counts no lane and no 🔄 for it. One a merge ended inside the run leaves 🏠 and is listed in
// `✅ done` as a lane's finished row is, in its place by its end (joshuafolkken/kit#7525). A `halfrun` or
// `prrun` a stop ended keeps its row, stopped at its stop: its next step is still to come
// (joshuafolkken/kit#7710). Its row is built from the hold, not the events, which still read it running.

type RootRead = Pick<
	LocalRead,
	'singles' | 'ended_roots' | 'lane_states' | 'stopped_single' | 'starting_single'
>

const { single_name_of } = run_board_single_row

function row_of(issue: number, status: ItemStatus, read: RowRead): BoardRow | undefined {
	const [row] = run_board_layout.local_layout_of(new Map([[issue, status]]), { read }).active

	return row
}

// A merge released the run's hold, so it ended merged; a stop kept it, so it stands stopped.
type EndState = Extract<ItemStatus['state'], 'merged' | 'stopped'>

function ended_status(run: EndedRoot, state: EndState): ItemStatus {
	return { state, started_ms: run.started_ms, ended_ms: run.ended_ms }
}

// A run that has not claimed its lane leads with 🚀 (joshuafolkken/kit#9263). It has reached no phase:
// the one its launch event reads would be drawn in 🚀's place.
function with_starting(row: BoardRow): BoardRow {
	const reason = { icon: run_board_labels.WAIT_ICONS.starting }

	if (row.status === undefined) return { ...row, reason }

	return { ...row, reason, status: { ...row.status, track: undefined, phase_ms: undefined } }
}

function live_row(root: RootRun, local: RootRead, read: RowRead): BoardRow | undefined {
	if (root.stopped !== undefined) {
		return row_of(root.issue, ended_status(root.stopped, 'stopped'), read)
	}

	// Its lane may be an earlier run's or have no record, which the carried run's rows set apart: the
	// hold already says this run is live, so its row is drawn whichever it is (joshuafolkken/kit#9242).
	const lanes = { ...local.lane_states, earlier: new Map(), unknown: [] }
	const status = run_board_status.statuses_of(root.events, lanes).get(root.issue)
	const row = status === undefined ? undefined : row_of(root.issue, status, read)

	return row !== undefined && root.is_starting === true ? with_starting(row) : row
}

// Every live single run's row, named by its command, in the order the checkouts were read
// (joshuafolkken/kit#8993); none where no single run reads a row.
function live_of(local: RootRead, read: RowRead): Pick<BoardLayout, 'singles'> {
	const singles = (local.singles ?? [])
		.map((single) => ({ name: single.command, row: live_row(single, local, read) }))
		.filter((single): single is SingleRow => single.row !== undefined)

	return singles.length === 0 ? {} : { singles }
}

// The ended runs' rows among the run's own, any row of the same issue replaced.
function active_of(
	active: ReadonlyArray<BoardRow>,
	ended: ReadonlyArray<EndedRoot>,
	state: EndState,
	read: RowRead,
): ReadonlyArray<BoardRow> {
	if (ended.length === 0) return active

	const statuses = new Map(ended.map((run) => [run.issue, ended_status(run, state)]))
	const rows = run_board_layout.local_layout_of(statuses, { read }).active
	const kept = active.filter((row) => !statuses.has(row.number))

	return [...kept, ...rows].toSorted(run_board_layout.active_order)
}

type RowKeep = (row: BoardRow) => boolean

// An epic left with no row is not drawn.
function queued_without(
	queued: ReadonlyArray<QueuedEntry>,
	is_kept: RowKeep,
): ReadonlyArray<QueuedEntry> {
	return queued
		.map((entry) =>
			entry.kind === 'epic' ? { ...entry, rows: entry.rows.filter((row) => is_kept(row)) } : entry,
		)
		.filter((entry) => (entry.kind === 'epic' ? entry.rows.length > 0 : is_kept(entry.row)))
}

// A single run is drawn under `🏠 runs` alone, so the header, which counts the other lists, counts none
// of it (joshuafolkken/kit#9242). Matched on the rows drawn there: a run that drew none keeps its other row.
function without_singles(layout: BoardLayout): BoardLayout {
	if (layout.singles === undefined) return layout

	const drawn = new Set(layout.singles.map((single) => single.row.number))

	function is_kept(row: BoardRow): boolean {
		return !drawn.has(row.number)
	}

	return {
		...layout,
		active: layout.active.filter((row) => is_kept(row)),
		queued: queued_without(layout.queued, is_kept),
		people: layout.people.filter((row) => is_kept(row)),
		unreached: layout.unreached.filter((row) => is_kept(row)),
		blockers: layout.blockers?.filter((row) => is_kept(row)),
		earlier: layout.earlier?.filter((row) => is_kept(row)),
	}
}

// The board's own single run: where a stop ended it, its row replaces the one its events read; where it
// has not claimed its lane, its row is drawn starting.
function layout_of(layout: BoardLayout, local: RootRead, read: RowRead): BoardLayout {
	const merged = active_of(layout.active, local.ended_roots ?? [], 'merged', read)
	const own = local.stopped_single === undefined ? [] : [local.stopped_single]
	const active = active_of(merged, own, 'stopped', read)

	return without_singles({
		...layout,
		active: active.map((row) => (row.number === local.starting_single ? with_starting(row) : row)),
		...live_of(local, read),
	})
}

const run_board_root_layout = { layout_of, single_name_of }

export { run_board_root_layout }
export { type SingleNamed } from './run-board-single-row'
