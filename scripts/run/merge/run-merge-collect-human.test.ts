import { backlog_drive_adopt } from '#scripts/backlog/backlog-drive-adopt'
import { issue_merged } from '#scripts/issue/issue-merged'
import { issue_state_cli } from '#scripts/issue/issue-state-cli'
import { josh_command } from '#scripts/josh/josh-run'
import { lane_close } from '#scripts/lane/lane-close'
import { lane_handoff } from '#scripts/lane/lane-handoff'
import { lane_ledger_write } from '#scripts/lane/lane-ledger-write'
import { run_carry, type RunCarry } from '#scripts/run/carry/run-carry'
import { run_event_stream, type RunEvent } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_hold } from '#scripts/run/hold/run-hold'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_merge_cleanup } from './run-merge-cleanup'
import { run_merge_cli } from './run-merge-cli'
import { run_merge_collect } from './run-merge-collect'

// joshuafolkken/kit#9757: a `needs-human-merge` child settles as `human-review`, a person merges it
// later, and no driver reads it again. `run:carry --end` collects it through the real `run:merge`
// recording, counted into the run's carry record as its owner: the `merge` event, ledger line and
// carry count, and the cleanup that deletes its `wip/<name>`.

vi.mock('#scripts/gh/git-gh-issue-write', () => ({
	git_gh_issue_write: { issue_add_label: vi.fn(), issue_try_comment: vi.fn() },
}))
vi.mock('#scripts/run/label/run-label', () => ({ run_label: { unmark: vi.fn() } }))
vi.mock('#scripts/lane/lane-reap', () => ({ lane_reap: { reap_child: vi.fn() } }))
vi.mock('#scripts/epic/epic-close', () => ({ epic_close: { close_completed_epics: vi.fn() } }))
vi.mock('#scripts/issue/issue-merged', () => ({ issue_merged: { read_merged: vi.fn() } }))
vi.mock('#scripts/issue/issue-state-cli', () => ({ issue_state_cli: { read_issue: vi.fn() } }))
vi.mock('#scripts/lane/lane-handoff', () => ({ lane_handoff: { is_ship_running: vi.fn() } }))
vi.mock('#scripts/lane/lane-ledger-write', () => ({ lane_ledger_write: { record_merge: vi.fn() } }))
vi.mock('#scripts/backlog/backlog-drive-adopt', () => ({
	backlog_drive_adopt: { active_lanes: vi.fn() },
}))
vi.mock('#scripts/run/event/run-event-stream-emit', () => ({
	run_event_stream_emit: {
		emit: vi.fn(),
		current_events: vi.fn(),
		invocation_or_all_events: vi.fn(),
	},
}))
vi.mock('./run-merge-cleanup', () => ({ run_merge_cleanup: { clean: vi.fn() } }))

const make_directory = temporary_directory('suite')
const DIRECTORY = '/repo/.git'
const CHILD = '9749'
const AT = '2026-12-15T07:35:22.000Z'
const CARRY: RunCarry = {
	invocation: 'backlogrun',
	started_at: AT,
	merged: 0,
	filed: 0,
	cuts: 0,
	failures: 0,
	outages: 0,
	owner_pid: 42,
	owner_start: 'start',
}
const OWNER = { pid: 42, start: 'start', transcript: undefined }

function event(pos: number, kind: string, text: string): RunEvent {
	return { pos, at: AT, kind, text }
}

const HUMAN_REVIEWED: ReadonlyArray<RunEvent> = [
	event(1, run_event_stream.EVENT_KIND.CHILD_LAUNCH, `#${CHILD} launched`),
	event(2, run_event_stream.EVENT_KIND.HUMAN_REVIEW, `#${CHILD} waiting for human review`),
]

function closed(is_merged: boolean): void {
	vi.mocked(issue_state_cli.read_issue).mockResolvedValue({
		kind: 'state',
		state: { state: 'CLOSED', labels: [], is_human_review: false },
	})
	vi.mocked(issue_merged.read_merged).mockResolvedValue(is_merged)
}

function carried(): void {
	vi.spyOn(run_carry, 'read_carry').mockReturnValue({ kind: 'carried', carry: CARRY })
	vi.spyOn(run_carry, 'repository_directory').mockResolvedValue(DIRECTORY)
}

beforeEach(() => {
	vi.spyOn(console, 'error').mockReturnValue()
	vi.spyOn(console, 'log').mockReturnValue()
	carried()
	vi.spyOn(lane_close, 'resolve_lane').mockResolvedValue({
		existing: undefined,
		targets: { directory: make_directory('lane-close-'), branch: `${CHILD}-lane` },
	})
	vi.spyOn(run_hold, 'worktree_directory').mockResolvedValue(undefined)
	vi.spyOn(josh_command, 'josh_run').mockResolvedValue({ code: 0, out: '', err: '' })
	vi.mocked(backlog_drive_adopt.active_lanes).mockResolvedValue([])
	vi.mocked(lane_handoff.is_ship_running).mockReturnValue(false)
	vi.mocked(run_event_stream_emit.current_events).mockResolvedValue(HUMAN_REVIEWED)
	vi.mocked(run_event_stream_emit.invocation_or_all_events).mockResolvedValue(HUMAN_REVIEWED)
})

describe('run_merge_collect.collect_merged — a human-merged human-review child', () => {
	it('records the merge and cleans its wip branch once a person merged it', async () => {
		closed(true)
		const record = vi.spyOn(run_merge_cli, 'record_merged')
		const apply = vi.spyOn(run_carry, 'apply_change').mockReturnValue(CARRY)

		await run_merge_collect.collect_merged(DIRECTORY)

		expect(record).toHaveBeenCalledWith(
			expect.objectContaining({ child: CHILD, is_uncounted: false, owner: OWNER }),
		)
		expect(apply).toHaveBeenCalled()
		expect(run_event_stream_emit.emit).toHaveBeenCalledWith(
			run_event_stream.EVENT_KIND.MERGE,
			expect.stringContaining(`#${CHILD}`),
			expect.anything(),
		)
		expect(lane_ledger_write.record_merge).toHaveBeenCalledWith(Number(CHILD), expect.any(Date))
		expect(run_merge_cleanup.clean).toHaveBeenCalledWith(CHILD)
	})

	it('leaves a human-review child nobody merged yet', async () => {
		closed(false)

		await run_merge_collect.collect_merged(DIRECTORY)

		expect(run_event_stream_emit.emit).not.toHaveBeenCalled()
		expect(run_merge_cleanup.clean).not.toHaveBeenCalled()
	})
})
