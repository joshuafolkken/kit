import { issue_cite } from '#scripts/issue/issue-cite'
import { lane_child_record } from '#scripts/lane/lane-child-record'
import { lane_process_table, type ProcessTable } from '#scripts/lane/lane-process-table'
import { run_ship_detach } from '#scripts/run/ship/run-ship-detach'
import type { BoardSpan } from './run-board-span'

// A handed-off run whose detached ship stopped keeps no hold, so its lane would draw no row; the ship's
// own result names the stop (joshuafolkken/kit#9308). The record has no end timestamp, so the row opens
// and closes at the launch. A ship still `running` keeps the run drawn in progress, since the worker's
// hold and process are gone once it ends its turn (joshuafolkken/kit#9931).

const STOPPED_RESULTS: ReadonlySet<string> = new Set(['failed', 'abnormal'])
const DRAWN_RESULTS: ReadonlySet<string> = new Set([...STOPPED_RESULTS, 'running'])

interface ShipLane {
	issue: string
	directory: string
}

interface ShipDrawn {
	launched_at: number
	is_stopped: boolean
}

// When `lane`'s detached ship was launched, only where it is running, failed or its supervisor died.
function drawn_ship(lane: ShipLane, repository: string, rows: ProcessTable): ShipDrawn | undefined {
	// No rows read: the record's own probes, since a reader of an empty table finds every process gone.
	const read = rows.length === 0 ? undefined : lane_process_table.start_reader(rows)
	const ship = run_ship_detach.read_result(repository, lane.issue, read)

	if (ship?.launched_at === undefined || !DRAWN_RESULTS.has(ship.result)) return undefined

	return { launched_at: ship.launched_at, is_stopped: STOPPED_RESULTS.has(ship.result) }
}

/** The row of `lane`'s detached ship in `repository`: stopped, or open while running; `undefined` otherwise. */
function span_of(lane: ShipLane, repository: string, rows: ProcessTable): BoardSpan | undefined {
	const keyword = lane_child_record.handed_keyword(repository, lane.issue)

	if (keyword === undefined) return undefined

	const ship = drawn_ship(lane, repository, rows)

	if (ship === undefined) return undefined

	return {
		invocation: `${keyword} ${issue_cite.plain_for('program', lane.issue)}`,
		started_ms: ship.launched_at,
		ended_ms: ship.is_stopped ? ship.launched_at : undefined,
	}
}

const run_board_ship_stop = { span_of }

export { run_board_ship_stop }
