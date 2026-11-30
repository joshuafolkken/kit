import { git_directory } from '#scripts/discovery/git-directory'
import type { CarryRead } from '#scripts/run/carry/run-carry'
import { run_hold } from '#scripts/run/hold/run-hold'
import { run_hold_ended } from '#scripts/run/hold/run-hold-ended'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_read_fixture } from './run-board-read-fixture'
import { run_board_records } from './run-board-records'
import { run_board_single } from './run-board-single'

// joshuafolkken/kit#9225: a board started in a linked worktree keys the root's hold, the lanes' records
// and the ended runs on the shared git directory, not on the worktree's own.

const { REPOSITORY: SHARED, arrange } = run_board_read_fixture
const OWN = `${SHARED}/worktrees/agent`
const LANE_GIT_DIRECTORY = `${SHARED}/worktrees/9225`
const TAKEN_AT = '2026-10-08T09:00:00.000Z'
const ISSUE = '9225'
const NONE: CarryRead = { kind: 'none' }

function held(is_single_in_lane?: boolean): ReturnType<typeof run_hold.read_hold> {
	return {
		kind: 'held',
		hold: { issue: ISSUE, taken_at: TAKEN_AT, pid: 1, is_fullrun: true, is_single_in_lane },
	}
}

// A worktree whose own git directory differs from the shared one: only the shared key holds anything.
function arrange_linked(): void {
	arrange(NONE, undefined)
	vi.spyOn(run_hold, 'worktree_directory').mockResolvedValue(OWN)
	vi.spyOn(git_directory, 'own_git_directory').mockReturnValue(LANE_GIT_DIRECTORY)
	vi.spyOn(run_board_records, 'read_records').mockImplementation((directory) =>
		directory === SHARED
			? [{ issue: ISSUE, state: 'running', changed_at: TAKEN_AT, changed_by: 'run:entry' }]
			: [],
	)
	const holds = new Map([
		[run_hold.hold_path(SHARED), held()],
		[run_hold.hold_path(LANE_GIT_DIRECTORY), held(true)],
	])

	vi.spyOn(run_hold, 'read_hold').mockImplementation((path) => holds.get(path) ?? { kind: 'free' })
	vi.spyOn(run_hold_ended, 'read_ended').mockImplementation((path) =>
		path === run_hold_ended.ended_path(SHARED)
			? [{ issue: ISSUE, taken_at: TAKEN_AT, ended_at: TAKEN_AT, is_fullrun: true }]
			: [],
	)
}

afterEach(() => vi.restoreAllMocks())

describe('run_board_single — a board started in a linked worktree', () => {
	it('reads the root’s single run and the lane’s', async () => {
		arrange_linked()

		const spans = await run_board_single.spans_here(false)

		expect(spans).toHaveLength(2)
	})

	it('reads the ended runs from the shared git directory', async () => {
		arrange_linked()

		const ended = await run_board_single.ended_here({
			invocation: 'backlogrun',
			started_ms: 0,
			ended_ms: undefined,
		})

		expect(ended).toHaveLength(1)
	})
})
