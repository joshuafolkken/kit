import { git_stash, type StashEntry } from '#scripts/git/stash/git-stash'
import { lane_launch_cli } from '#scripts/lane/lane-launch-cli'
import { run_carry } from '#scripts/run/carry/run-carry'
import { run_event_setup } from '#scripts/run/event/run-event-setup'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backlog_drive_holder } from './backlog-drive-holder'
import { backlog_drive_launch } from './backlog-drive-launch'
import { backlog_drive_owner } from './backlog-drive-owner'
import { backlog_drive_split_unit } from './backlog-drive-split-unit'
import { backlog_measure_close } from './backlog-measure-close'

const OWNER = '4242'
const PARKED = '9441'
const OTHER_ISSUE = '9442'
const CARRY = run_carry.fresh_carry('backlogrun', run_carry.NO_OWNER, new Date(0))
const OWN_MESSAGE = backlog_drive_launch.issue_latest_stash(PARKED)
const OWN: StashEntry = { selector: 'stash@{0}', subject: `On main: ${OWN_MESSAGE}` }
const SHARED: StashEntry = {
	selector: 'stash@{1}',
	subject: `On main: ${backlog_drive_launch.LATEST_STASH_MESSAGE}`,
}

function launched_with(): ReadonlyArray<string | undefined> {
	return vi.mocked(lane_launch_cli.launch_ready_lane).mock.calls.map(([context]) => context.stash)
}

beforeEach(() => {
	vi.spyOn(backlog_drive_owner, 'assert_current').mockResolvedValue(CARRY)
	vi.spyOn(lane_launch_cli, 'launch_ready_lane').mockResolvedValue({ kind: 'launched', pid: '1' })
	// The stage a launch writes goes to the checkout's own stream, which is a live run's: never from a test.
	vi.spyOn(run_event_setup, 'emit').mockResolvedValue()
	vi.spyOn(run_event_stream_emit, 'emit').mockResolvedValue()
	vi.spyOn(backlog_measure_close, 'outcome').mockResolvedValue('launch')
	vi.spyOn(backlog_drive_split_unit, 'run').mockResolvedValue('launch')
	vi.spyOn(backlog_drive_holder, 'holder').mockResolvedValue(undefined)
})

afterEach(() => {
	vi.restoreAllMocks()
})

// joshuafolkken/kit#9441: the update the driver ran for one park goes to that lane's relaunch only.
describe('backlog_drive_launch.launch — an Issue-named josh latest stash', () => {
	it('hands the parked Issue its own stash ahead of the shared one', async () => {
		vi.spyOn(git_stash, 'list').mockResolvedValue([OWN, SHARED])

		await backlog_drive_launch.launch(PARKED, OWNER)

		expect(launched_with()).toStrictEqual([OWN_MESSAGE])
	})

	it('never hands another Issue the parked Issue stash', async () => {
		vi.spyOn(git_stash, 'list').mockResolvedValue([OWN])

		await backlog_drive_launch.launch(OTHER_ISSUE, OWNER)

		expect(launched_with()).toStrictEqual([undefined])
	})
})
