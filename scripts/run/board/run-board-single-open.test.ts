import path from 'node:path'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_single_hold } from '#scripts/lane/lane-single-hold'
import { lane_starting } from '#scripts/lane/lane-starting'
import { lane_state, type LaneStateRecord } from '#scripts/lane/lane-state'
import { lane_state_record } from '#scripts/lane/lane-state-record'
import type { HoldRead } from '#scripts/run/hold/run-hold'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_read_fixture } from './run-board-read-fixture'
import { run_board_records } from './run-board-records'
import { run_board_ship_stop } from './run-board-ship-stop'
import { run_board_single } from './run-board-single'

// joshuafolkken/kit#9348: the start check reads only the open lane records, and draws the same rows a
// read of every record draws.

const { REPOSITORY, arrange } = run_board_read_fixture
const TAKEN_AT = '2026-12-01T09:00:00.000Z'
const STARTED_MS = Date.parse(TAKEN_AT)
const ENDED = '1'
const HELD = '2'
const STARTING = '3'
const SHIP_STOPPED = '4'
const STATES: Record<string, LaneStateRecord['state']> = {
	[ENDED]: 'ended',
	[HELD]: 'running',
	[STARTING]: 'open',
	[SHIP_STOPPED]: 'running',
}
const ISSUES = Object.keys(STATES)
const OPEN_ISSUES = [HELD, STARTING, SHIP_STOPPED]
const FREE: HoldRead = { kind: 'free' }
const create_folder = temporary_directory()

function record(issue: string): LaneStateRecord {
	return { issue, state: STATES[issue] ?? 'open', changed_at: TAKEN_AT, changed_by: 'lane:close' }
}

function held(issue: string): HoldRead {
	return {
		kind: 'held',
		hold: { issue, taken_at: TAKEN_AT, pid: 1, is_fullrun: true, is_single_in_lane: true },
	}
}

function file_name(issue: string): string {
	return lane_state_record.record_name(REPOSITORY, issue)
}

// Real records in a temporary folder, read by the real `read_records`.
function arrange_records(): void {
	const folder = create_folder('run-board-single-open-')

	vi.mocked(run_board_records.read_records).mockRestore()
	run_board_records.clear()
	vi.spyOn(lane_state, 'state_path').mockImplementation((_d, issue) =>
		path.join(folder, file_name(issue)),
	)
	vi.spyOn(lane_state, 'recorded_issues').mockReturnValue(ISSUES)
	vi.spyOn(lane_state_record, 'read_record_file')

	for (const issue of ISSUES) {
		stamp_file.replace_stamp(lane_state.state_path(REPOSITORY, issue), record(issue))
	}
}

// Every source a lane's row is drawn from answers for the ended lane too, so a read ended record would
// draw a row.
function arrange_lanes(): void {
	arrange({ kind: 'none' }, undefined)
	arrange_records()
	vi.spyOn(lane_single_hold, 'is_unclaimed').mockReturnValue(false)
	vi.spyOn(lane_single_hold, 'read').mockImplementation((directory) => {
		const issue = path.basename(directory)

		return [HELD, ENDED].includes(issue) ? held(issue) : FREE
	})
	vi.spyOn(lane_starting, 'run_of').mockImplementation(({ issue }) =>
		[STARTING, ENDED].includes(issue) ? { keyword: 'fullrun', started_ms: STARTED_MS } : undefined,
	)
	vi.spyOn(run_board_ship_stop, 'span_of').mockImplementation(({ issue }) =>
		[SHIP_STOPPED, ENDED].includes(issue)
			? { invocation: `fullrun #${issue}`, started_ms: STARTED_MS, ended_ms: STARTED_MS }
			: undefined,
	)
}

function by_name(left: string, right: string): number {
	return left.localeCompare(right)
}

function read_files(): Array<string> {
	return vi
		.mocked(lane_state_record.read_record_file)
		.mock.calls.map(([file]) => path.basename(file))
		.toSorted(by_name)
}

afterEach(() => vi.restoreAllMocks())

describe('run_board_single.spans_here reading only the open lane records', () => {
	it('draws the rows a read of every record draws', async () => {
		arrange_lanes()
		const open = await run_board_single.spans_here(false)

		// The read before #9348: every record, then the ended ones dropped by the caller.
		vi.spyOn(run_board_records, 'read_records').mockReturnValue(
			ISSUES.map((issue) => record(issue)).filter((lane) => lane.state !== 'ended'),
		)
		const full = await run_board_single.spans_here(false)

		expect(open).toStrictEqual(full)
		expect(open?.map((span) => span.invocation)).toStrictEqual(
			OPEN_ISSUES.map((issue) => `fullrun #${issue}`),
		)
	})

	it('reads no ended record in the next process', async () => {
		arrange_lanes()
		await run_board_single.spans_here(false)
		run_board_records.clear()
		vi.mocked(lane_state_record.read_record_file).mockClear()

		await run_board_single.spans_here(false)

		const open_files = OPEN_ISSUES.map((issue) => file_name(issue))

		expect(read_files()).toStrictEqual(open_files.toSorted(by_name))
	})
})
