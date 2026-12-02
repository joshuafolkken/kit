import { issue_cite } from '#scripts/issue/issue-cite'
import { lane_child_record } from '#scripts/lane/lane-child-record'
import { lane_process_table, type ProcessTable } from '#scripts/lane/lane-process-table'
import { run_ship_detach } from '#scripts/run/ship/run-ship-detach'
import type { BoardSpan } from './run-board-span'

// A handed-off run whose detached ship stopped keeps no hold, so its lane would draw no row; the ship's
// own result names the stop (joshuafolkken/kit#9308). The record has no end timestamp, so the row opens
// and closes at the launch.

const STOPPED_RESULTS: ReadonlySet<string> = new Set(['failed', 'abnormal'])

interface ShipLane {
	issue: string
	directory: string
}

// When `lane`'s detached ship was launched, only where it failed or its supervisor died.
function stopped_at(lane: ShipLane, repository: string, rows: ProcessTable): number | undefined {
	// No rows read: the record's own probes, since a reader of an empty table finds every process gone.
	const read = rows.length === 0 ? undefined : lane_process_table.start_reader(rows)
	const ship = run_ship_detach.read_result(repository, lane.issue, read)

	return ship !== undefined && STOPPED_RESULTS.has(ship.result) ? ship.launched_at : undefined
}

/** The stopped row of `lane`'s detached ship in `repository`; `undefined` where its ship did not stop. */
function span_of(lane: ShipLane, repository: string, rows: ProcessTable): BoardSpan | undefined {
	const keyword = lane_child_record.handed_keyword(repository, lane.issue)

	if (keyword === undefined) return undefined

	const launched_at = stopped_at(lane, repository, rows)

	if (launched_at === undefined) return undefined

	return {
		invocation: `${keyword} ${issue_cite.plain_for('program', lane.issue)}`,
		started_ms: launched_at,
		ended_ms: launched_at,
	}
}

const run_board_ship_stop = { span_of }

export { run_board_ship_stop }
