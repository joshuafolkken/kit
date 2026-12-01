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
const OTHER_START = 'another start'
const make_directory = temporary_directory()

function record_path(repository: string): string {
	return durable_state.path(durable_state.PREFIX.HANDOFF_CHILD, repository, `-${ISSUE}.json`)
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
		expect(lane_child_record.record(ISSUE, process.pid)).toBe(true)
		expect(lane_child_record.live_pid(ISSUE)).toBe(process.pid)
		expect(lane_child_record.live_pid('9270')).toBeUndefined()
	})

	it('answers nothing for a reused pid, whose start time differs', () => {
		lane_child_record.record(ISSUE, process.pid)

		expect(lane_child_record.live_pid(ISSUE, () => OTHER_START)).toBeUndefined()
	})

	it('answers nothing where the start time cannot be read', () => {
		lane_child_record.record(ISSUE, process.pid)

		expect(lane_child_record.live_pid(ISSUE, () => undefined)).toBeUndefined()
	})

	it('answers nothing once the process has ended', () => {
		lane_child_record.record(ISSUE, process.pid)
		vi.spyOn(process, 'kill').mockImplementation(() => {
			throw Object.assign(new Error('gone'), { code: 'ESRCH' })
		})

		expect(lane_child_record.live_pid(ISSUE)).toBeUndefined()
	})

	it('answers nothing for a corrupt record', () => {
		const target = record_path(git_common_directory.repository() ?? '')

		mkdirSync(path.dirname(target), { recursive: true })
		writeFileSync(target, '{"pid":')

		expect(lane_child_record.live_pid(ISSUE)).toBeUndefined()
	})
})

describe('lane_child_record.record — what it cannot record', () => {
	it('answers false, recording nothing, where the start time cannot be read', () => {
		vi.spyOn(process_identity, 'read_start').mockReturnValue(undefined)

		expect(lane_child_record.record(ISSUE, process.pid)).toBe(false)
		expect(lane_child_record.live_pid(ISSUE, () => OTHER_START)).toBeUndefined()
	})

	it('answers false outside a repository', () => {
		vi.spyOn(git_common_directory, 'repository').mockReturnValue(undefined)

		expect(lane_child_record.record(ISSUE, process.pid)).toBe(false)
		expect(lane_child_record.live_pid(ISSUE)).toBeUndefined()
	})
})
