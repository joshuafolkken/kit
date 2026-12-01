import path from 'node:path'
import { followup_completed } from '#scripts/followup/followup-completed'
import { git_gh_pr_read, type PullMergeState } from '#scripts/gh/git-gh-pr-read'
import { lane_ledger_write } from '#scripts/lane/lane-ledger-write'
import { lane_registry, type LaneInfo } from '#scripts/lane/lane-registry'
import { run_carry } from '#scripts/run/carry/run-carry'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_merge_dated } from '#scripts/run/merge/run-merge-dated'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_ship, type ShipSection } from './run-ship'
import { run_ship_detach } from './run-ship-detach'
import { run_ship_lane_close } from './run-ship-lane-close'
import type { ShipArguments } from './run-ship-steps'
import { run_ship_supervised } from './run-ship-supervised'

// joshuafolkken/kit#9274: a ship its worker ran without detaching puts its lane's merge on record
// itself, through the live record path, so a worker that ends before its post-merge step loses nothing.

const make_directory = temporary_directory('suite')
const REPOSITORY = path.join(make_directory('run-ship-lane-record-'), 'repository.git')
const ISSUE = '9270'
const MERGED_TEXT = `#${ISSUE} merged`
const REPORTED_AT = '2026-12-01T09:10:18.818Z'
const REPORT: RunEvent = {
	pos: 1,
	at: REPORTED_AT,
	kind: 'ship-stage',
	text: `#${ISSUE} report done preflight,sync,gate,commit,followup,report`,
}
const LANE: LaneInfo = {
	issue: ISSUE,
	branch: `${ISSUE}-lane`,
	directory: `/lanes/${ISSUE}`,
	seat: undefined,
	development_port: undefined,
	preview_port: undefined,
	output: undefined,
	is_stranded: false,
}
const MERGED_STATE: PullMergeState = {
	is_merged: true,
	merged_at: REPORTED_AT,
	head_sha: 'abc1234',
	merge_state_status: 'UNKNOWN',
}
const OPEN_STATE: PullMergeState = { ...MERGED_STATE, is_merged: false, merged_at: undefined }
const OUTSIDE_LANE = '/repo'
const LIST_FAILURE = 'no worktrees'
const args = { number: ISSUE } as unknown as ShipArguments

const emit = vi.spyOn(run_event_stream_emit, 'emit')
const record_merge = vi.spyOn(lane_ledger_write, 'record_merge')
const close_merged = vi.spyOn(run_ship_lane_close, 'close_merged')
const exit_code = vi.spyOn(run_ship, 'exit_code')
const list_lanes = vi.spyOn(lane_registry, 'list_lanes')
const merge_state = vi.spyOn(git_gh_pr_read, 'pr_get_merge_state')
const cwd = vi.spyOn(process, 'cwd')
const info = vi.spyOn(console, 'info')

vi.spyOn(run_ship_detach, 'is_supervised').mockReturnValue(false)
vi.spyOn(run_carry, 'repository_directory').mockResolvedValue(REPOSITORY)

// The ship's report, then whatever the code under test has emitted since.
async function read_stream(): Promise<Array<RunEvent>> {
	const emitted = emit.mock.calls.map(([kind, text]) => ({ ...REPORT, kind, text }))

	return [REPORT, ...emitted]
}

vi.spyOn(run_event_stream_emit, 'invocation_or_all_events').mockImplementation(read_stream)
vi.spyOn(run_event_stream_emit, 'current_events').mockImplementation(read_stream)

function followup_section(out: string | undefined): ShipSection {
	return { header: run_ship.FOLLOWUP_HEADER, body: '', code: 0, ...(out !== undefined && { out }) }
}

function expect_one_record(): void {
	const at = new Date(REPORTED_AT)

	expect(emit).toHaveBeenCalledExactlyOnceWith('merge', MERGED_TEXT, { at })
	expect(record_merge).toHaveBeenCalledExactlyOnceWith(Number(ISSUE), at)
}

beforeEach(() => {
	emit.mockReset().mockResolvedValue(undefined)
	record_merge.mockReset().mockResolvedValue(undefined)
	close_merged.mockReset().mockResolvedValue(undefined)
	exit_code.mockReset().mockReturnValue(0)
	list_lanes.mockReset().mockResolvedValue([LANE])
	merge_state.mockReset().mockResolvedValue(MERGED_STATE)
	cwd.mockReset().mockReturnValue(LANE.directory)
	info.mockReset().mockReturnValue(undefined)
})

describe('run_ship_supervised.finish — the merge of a ship nobody detached', () => {
	it('records the event and the ledger line with no worker left, and closes nothing (ac-dbf57994)', async () => {
		await run_ship_supervised.finish(args, [])

		expect_one_record()
		expect(close_merged).not.toHaveBeenCalled()
	})

	it('records once when the live worker records after the ship (ac-d9574339)', async () => {
		await run_ship_supervised.finish(args, [])
		await run_merge_dated.put_on_record(ISSUE, new Date())

		expect_one_record()
	})

	it('records once when the live worker recorded before the ship', async () => {
		await run_merge_dated.put_on_record(ISSUE, new Date())
		await run_ship_supervised.finish(args, [])

		expect_one_record()
	})

	it('records nothing for a ship that stopped for a human merge, then the real merge once', async () => {
		merge_state.mockResolvedValue(OPEN_STATE)
		await run_ship_supervised.finish(args, [])

		expect(emit).not.toHaveBeenCalled()
		expect(record_merge).not.toHaveBeenCalled()

		await run_merge_dated.put_on_record(ISSUE, new Date())

		expect_one_record()
	})

	it('records nothing for a ship that failed', async () => {
		exit_code.mockReturnValue(1)

		await run_ship_supervised.finish(args, [])

		expect(emit).not.toHaveBeenCalled()
		expect(record_merge).not.toHaveBeenCalled()
	})
})

describe('run_ship_supervised.finish — the followup output as the merge proof', () => {
	it('records once from a completed followup while the pull request is unread', async () => {
		const out = `first\n${followup_completed.COMPLETED_LINE}\nlast`

		merge_state.mockResolvedValue(undefined)
		await run_ship_supervised.finish(args, [followup_section(out)])

		expect_one_record()
		expect(merge_state).not.toHaveBeenCalled()
	})

	it('records nothing from a human-merge stop while the pull request is open', async () => {
		merge_state.mockResolvedValue(OPEN_STATE)
		await run_ship_supervised.finish(args, [followup_section('Human merge required')])

		expect(emit).not.toHaveBeenCalled()
		expect(record_merge).not.toHaveBeenCalled()
	})

	it('reads the pull request of a ship that skipped its followup', async () => {
		await run_ship_supervised.finish(args, [followup_section(undefined)])

		expect_one_record()
		expect(merge_state).toHaveBeenCalledExactlyOnceWith(LANE.branch)
	})
})

describe('run_ship_lane_close.record_merged', () => {
	it('records nothing for a ship typed outside its lane', async () => {
		cwd.mockReturnValue(OUTSIDE_LANE)

		await run_ship_lane_close.record_merged(ISSUE)

		expect(emit).not.toHaveBeenCalled()
		expect(record_merge).not.toHaveBeenCalled()
	})

	it('reports a lane it cannot look up and never fails the ship', async () => {
		list_lanes.mockRejectedValue(new Error(LIST_FAILURE))

		await expect(run_ship_lane_close.record_merged(ISSUE)).resolves.toBeUndefined()

		expect(info).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(LIST_FAILURE))
	})
})
