import { rmSync } from 'node:fs'
import path from 'node:path'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_state, type LaneStateRecord } from '#scripts/lane/lane-state'
import { lane_state_record } from '#scripts/lane/lane-state-record'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_ended_stamps } from './run-board-ended-stamps'
import { run_board_records } from './run-board-records'

const REPOSITORY = '/repo/.git'
const CHANGED_AT = '2026-11-19T00:00:00.000Z'
// The live state folder held 2,152 records, nearly all ended (joshuafolkken/kit#9348).
const ENDED_COUNT = 2100
const CHECK_BUDGET_MS = 50
const create_folder = temporary_directory()

interface Records {
	write: (issue: string, state: LaneStateRecord['state']) => void
	remove: (issue: string) => void
	list: (...issues: Array<string>) => void
}

function record(issue: string, state: LaneStateRecord['state']): LaneStateRecord {
	return { issue, state, changed_at: CHANGED_AT, changed_by: 'lane:close' }
}

// The records listed are files in a temporary folder: never a real record from a test.
function arrange(): Records {
	const folder = create_folder('run-board-records-')

	function file_of(issue: string): string {
		return path.join(folder, lane_state_record.record_name(REPOSITORY, issue))
	}

	run_board_records.clear()
	vi.spyOn(lane_state, 'state_path').mockImplementation((_directory, issue) => file_of(issue))
	vi.spyOn(lane_state, 'recorded_issues').mockReturnValue([])
	vi.spyOn(lane_state_record, 'read_record_file')

	return {
		write: (issue, state) => {
			stamp_file.replace_stamp(file_of(issue), record(issue, state))
		},
		remove: (issue) => {
			rmSync(file_of(issue))
		},
		list: (...issues) => vi.mocked(lane_state.recorded_issues).mockReturnValue(issues),
	}
}

function read(): Array<LaneStateRecord> {
	return run_board_records.read_records(REPOSITORY)
}

function read_open(): Array<LaneStateRecord> {
	return run_board_records.read_records(REPOSITORY, 'open')
}

// Each lane state once, ended twice; listed.
function write_every_state(records: Records): void {
	const states: Array<LaneStateRecord['state']> = [
		'ended',
		'open',
		'running',
		'paused',
		'human-review',
		'ended',
	]

	for (const [index, state] of states.entries()) records.write(String(index + 1), state)
	records.list(...states.map((_state, index) => String(index + 1)))
}

// `ENDED_COUNT` ended records and one running, listed.
function write_many_ended(records: Records): void {
	const issues = Array.from({ length: ENDED_COUNT }, (_value, index) => String(index + 1))

	for (const issue of issues) records.write(issue, 'ended')
	records.write('open', 'running')
	records.list(...issues, 'open')
}

function reads_of(): number {
	return vi.mocked(lane_state_record.read_record_file).mock.calls.length
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_records.read_records — re-reads only the records whose files changed', () => {
	it('does not read an unchanged record again, and returns the same records', () => {
		const records = arrange()

		records.write('1', 'ended')
		records.list('1')
		const first = read()

		vi.mocked(lane_state_record.read_record_file).mockClear()

		expect(read()).toEqual(first)
		expect(lane_state_record.read_record_file).not.toHaveBeenCalled()
	})

	it('reads a rewritten record anew', () => {
		const records = arrange()

		records.write('1', 'running')
		records.list('1')
		read()
		records.write('1', 'ended')

		expect(read()).toEqual([record('1', 'ended')])
	})

	it('adds a record that appeared since the last read', () => {
		const records = arrange()

		records.write('1', 'ended')
		records.list('1')
		read()
		records.write('2', 'running')
		records.list('1', '2')

		expect(read()).toEqual([record('1', 'ended'), record('2', 'running')])
	})
})

describe('run_board_records.read_records — holds no more than the records on disk', () => {
	it('drops a removed record from the result and from the cache', () => {
		const records = arrange()

		records.write('1', 'ended')
		records.write('2', 'ended')
		records.list('1', '2')
		read()
		records.remove('2')
		records.list('1')

		expect(read()).toEqual([record('1', 'ended')])
		expect(run_board_records.cached_count(REPOSITORY)).toBe(1)
	})

	it('drops a record listed but gone before its file was read', () => {
		const records = arrange()

		records.write('1', 'ended')
		records.list('1', '2')

		expect(read()).toEqual([record('1', 'ended')])
		expect(run_board_records.cached_count(REPOSITORY)).toBe(1)
	})
})

describe("run_board_records.read_records 'open' — the full read's lanes not ended", () => {
	it('returns every record the full read has but the ended ones', () => {
		write_every_state(arrange())

		const open = read_open()

		expect(open).toEqual(read().filter((entry) => entry.state !== 'ended'))
		expect(open.map((entry) => entry.issue)).toEqual(['2', '3', '4', '5'])
	})

	it('reads no ended record again, in this process or the next', () => {
		write_every_state(arrange())
		read_open()
		vi.mocked(lane_state_record.read_record_file).mockClear()
		read_open()
		run_board_records.clear()
		read_open()

		expect(reads_of()).toBe(8)
	})

	it('reads a record again once it is rewritten, an ended lane reopened', () => {
		const records = arrange()

		records.write('1', 'ended')
		records.list('1')
		read_open()
		records.write('1', 'open')
		run_board_records.clear()

		expect(read_open()).toEqual([record('1', 'open')])
	})
})

describe("run_board_records.read_records 'open' — the saved ended stamps", () => {
	it('reads every record, with the same result, where the stamps are missing', () => {
		write_every_state(arrange())
		const first = read_open()

		run_board_records.clear()
		rmSync(run_board_ended_stamps.stamps_path(REPOSITORY))
		vi.mocked(lane_state_record.read_record_file).mockClear()

		expect(read_open()).toEqual(first)
		expect(reads_of()).toBe(6)
	})

	it('reads every record, with the same result, where the stamps are not stamps', () => {
		write_every_state(arrange())
		const first = read_open()

		run_board_records.clear()
		stamp_file.replace_text_stamp(run_board_ended_stamps.stamps_path(REPOSITORY), '{"1": 1')
		vi.mocked(lane_state_record.read_record_file).mockClear()

		expect(read_open()).toEqual(first)
		expect(reads_of()).toBe(6)
	})

	it('reads only the open records among more than 2,000 ended ones, within 50 ms', () => {
		write_many_ended(arrange())
		read_open()
		run_board_records.clear()
		vi.mocked(lane_state_record.read_record_file).mockClear()
		const started = performance.now()

		expect(read_open()).toEqual([record('open', 'running')])
		expect(performance.now() - started).toBeLessThan(CHECK_BUDGET_MS)
		expect(reads_of()).toBe(1)
	})
})
