import { existsSync } from 'node:fs'
import path from 'node:path'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_state } from '#scripts/lane/lane-state'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_ended_stamps } from './run-board-ended-stamps'

const REPOSITORY = '/repo/.git'
const create_folder = temporary_directory()

// The stamps are kept in a temporary folder: never the real state folder from a test.
function arrange(): string {
	const folder = create_folder('run-board-ended-stamps-')

	vi.spyOn(lane_state, 'state_path').mockImplementation((_directory, issue) =>
		path.join(folder, `record-${issue}.json`),
	)

	return run_board_ended_stamps.stamps_path(REPOSITORY)
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_ended_stamps — kept beside the lane records', () => {
	it('reads back the stamps it saved', () => {
		arrange()
		const stamps = new Map([['1', 'a:1:2']])

		run_board_ended_stamps.save(REPOSITORY, new Map(), stamps)

		expect(run_board_ended_stamps.load(REPOSITORY)).toEqual(stamps)
	})

	it('reads no stamps where the file is missing or not stamps', () => {
		const file = arrange()

		expect(run_board_ended_stamps.load(REPOSITORY)).toEqual(new Map())

		stamp_file.replace_text_stamp(file, '["1"]')

		expect(run_board_ended_stamps.load(REPOSITORY)).toEqual(new Map())
	})
})

describe('run_board_ended_stamps.save — a shortcut, never a failure', () => {
	it('writes nothing where the stamps did not change', () => {
		const file = arrange()
		const stamps = new Map([['1', 'a:1:2']])

		run_board_ended_stamps.save(REPOSITORY, stamps, new Map(stamps))

		expect(existsSync(file)).toBe(false)
	})

	it('does not throw where the write fails', () => {
		arrange()
		vi.spyOn(stamp_file, 'replace_stamp').mockImplementation(() => {
			throw new Error('disk full')
		})

		expect(() => {
			run_board_ended_stamps.save(REPOSITORY, new Map(), new Map([['1', 'a:1:2']]))
		}).not.toThrow()
	})
})
