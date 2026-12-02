import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { git_common_directory } from '#scripts/git/git-common-directory'
import { durable_state } from '#scripts/josh/durable-state'
import { process_identity } from '#scripts/josh/process-identity'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_child_record } from './lane-child-record'

// joshuafolkken/kit#9269: a `run:handoff` child is found by the pid and start time recorded for it.

const ISSUE = '9269'
const FULLRUN = 'fullrun'
const HALFRUN = 'halfrun'
const OTHER_START = 'another start'
const make_directory = temporary_directory()

function record_path(repository: string): string {
	return durable_state.path(durable_state.PREFIX.HANDOFF_CHILD, repository, `-${ISSUE}.json`)
}

// Nothing is signalled: every other process reads as alive.
function end_process(ended: number): void {
	vi.spyOn(process, 'kill').mockImplementation((pid) => {
		if (pid === ended) throw Object.assign(new Error('gone'), { code: 'ESRCH' })

		return true
	})
}

beforeEach(() => {
	const repository = make_directory('josh-lane-child-record-')

	vi.spyOn(git_common_directory, 'repository').mockReturnValue(repository)
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('lane_child_record', () => {
	it('reads back the process it recorded, for that issue alone', () => {
		expect(lane_child_record.record(ISSUE, process.pid, FULLRUN)).toBe(true)
		expect(lane_child_record.live_pids(ISSUE)).toStrictEqual([process.pid])
		expect(lane_child_record.live_pids('9270')).toStrictEqual([])
	})

	it('answers nothing for a reused pid, whose start time differs', () => {
		lane_child_record.record(ISSUE, process.pid, FULLRUN)

		expect(lane_child_record.live_pids(ISSUE, () => OTHER_START)).toStrictEqual([])
	})

	it('answers nothing where the start time cannot be read', () => {
		lane_child_record.record(ISSUE, process.pid, FULLRUN)

		expect(lane_child_record.live_pids(ISSUE, () => undefined)).toStrictEqual([])
	})

	it('answers nothing once the process has ended', () => {
		lane_child_record.record(ISSUE, process.pid, FULLRUN)
		end_process(process.pid)

		expect(lane_child_record.live_pids(ISSUE)).toStrictEqual([])
	})

	it('answers nothing for a corrupt record', () => {
		const target = record_path(git_common_directory.repository() ?? '')

		mkdirSync(path.dirname(target), { recursive: true })
		writeFileSync(target, '{"pid":')

		expect(lane_child_record.live_pids(ISSUE)).toStrictEqual([])
	})
})

describe('lane_child_record.record — a second child of one issue', () => {
	it('keeps the first while it is alive, each with its keyword', () => {
		lane_child_record.record(ISSUE, process.ppid, HALFRUN)
		lane_child_record.record(ISSUE, process.pid, FULLRUN)

		expect(lane_child_record.live_children(ISSUE)).toMatchObject([
			{ pid: process.ppid, keyword: HALFRUN },
			{ pid: process.pid, keyword: FULLRUN },
		])
	})

	it('drops the first once it has ended', () => {
		lane_child_record.record(ISSUE, process.ppid, HALFRUN)
		end_process(process.ppid)
		lane_child_record.record(ISSUE, process.pid, FULLRUN)
		vi.mocked(process.kill).mockRestore()

		// Both read as alive again, so the first is missing only if the file dropped it.
		expect(lane_child_record.live_pids(ISSUE)).toStrictEqual([process.pid])
	})
})

describe('lane_child_record.record — what it cannot record', () => {
	it('answers false, recording nothing, where the start time cannot be read', () => {
		vi.spyOn(process_identity, 'read_start').mockReturnValue(undefined)

		expect(lane_child_record.record(ISSUE, process.pid, FULLRUN)).toBe(false)
		expect(lane_child_record.live_pids(ISSUE, () => OTHER_START)).toStrictEqual([])
	})

	it('answers false outside a repository', () => {
		vi.spyOn(git_common_directory, 'repository').mockReturnValue(undefined)

		expect(lane_child_record.record(ISSUE, process.pid, FULLRUN)).toBe(false)
		expect(lane_child_record.live_pids(ISSUE)).toStrictEqual([])
	})
})

describe('lane_child_record.handed_keyword', () => {
	it('names the last keyword handed off, even after the process ended', () => {
		const repository = git_common_directory.repository() ?? ''

		lane_child_record.record(ISSUE, process.pid, FULLRUN)
		end_process(process.pid)

		expect(lane_child_record.handed_keyword(repository, ISSUE)).toBe(FULLRUN)
	})

	it('answers undefined where the issue was never handed off', () => {
		const repository = git_common_directory.repository() ?? ''

		expect(lane_child_record.handed_keyword(repository, ISSUE)).toBeUndefined()
	})
})
