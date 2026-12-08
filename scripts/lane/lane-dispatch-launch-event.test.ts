import os from 'node:os'
import path from 'node:path'
import { agent_diagnostics } from '#scripts/agent/agent-diagnostics'
import { agent_role_profile } from '#scripts/agent/agent-role-profile'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { agent_session_environment } from '#scripts/josh/agent-session-environment'
import { run_board_estimate_record } from '#scripts/run/board/run-board-estimate-record'
import { detached_launch } from '#scripts/run/detached-launch'
import { run_event_stream } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_label } from '#scripts/run/label/run-label'
import { run_park } from '#scripts/run/park/run-park'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_dispatch } from './lane-dispatch'
import { lane_ledger_write } from './lane-ledger-write'
import { lane_output } from './lane-output'
import { lane_registry, type LaneInfo } from './lane-registry'
import { lane_seat_fixture } from './lane-seat-fixture'
import { lane_state, type RecordOutcome } from './lane-state'

// joshuafolkken/kit#2464: the stall detector ages the last dispatch from the stream's `child-launch`, and
// nothing wrote one — so minutes after a launch every stall read "hours since the last dispatch". This
// pins that a started child is recorded, and that a launch which started nothing is not.

const ISSUE = '2464'
const LANE_DIRECTORY = path.join(os.tmpdir(), 'josh-test-lanes', `${ISSUE}-lane`)
const LOG_PATH = path.join(os.tmpdir(), `josh-lane-dispatch-${ISSUE}.log`)
const PID = 2464
const SPAWN_FAILURE = 'spawn claude ENOENT'
const SKIPPED: RecordOutcome = { kind: 'skipped', reason: 'test' }

const launch = vi.spyOn(detached_launch, 'launch')
const emit = vi.spyOn(run_event_stream_emit, 'emit')

const LANE: LaneInfo = {
	issue: ISSUE,
	branch: `${ISSUE}-lane`,
	directory: LANE_DIRECTORY,
	seat: 1,
	development_port: undefined,
	preview_port: undefined,
	output: undefined,
	is_stranded: false,
}

beforeEach(lane_seat_fixture.mock_start)

beforeEach(() => {
	for (const key of agent_session_environment.PARENT_SESSION_KEYS) vi.stubEnv(key, '')
	vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'session')
	vi.stubEnv('CODEX_THREAD_ID', '')
	vi.spyOn(agent_diagnostics, 'check').mockReturnValue({ kind: 'ready' })
	vi.spyOn(lane_registry, 'find_open_lane').mockResolvedValue(LANE)
	vi.spyOn(lane_output, 'record_output').mockResolvedValue({
		kind: 'recorded',
		lane: { ...LANE, output: LOG_PATH },
		output: LOG_PATH,
	})
	vi.spyOn(git_gh_command, 'issue_apply_label').mockResolvedValue({ is_applied: true })
	vi.spyOn(git_gh_command, 'issue_clear_label').mockResolvedValue(true)
	vi.spyOn(run_label, 'unmark').mockResolvedValue(true)
	emit.mockResolvedValue(undefined)
})

// The dispatch's estimate write stays off the real board read (joshuafolkken/kit#7775).
beforeEach(() => {
	vi.spyOn(run_board_estimate_record, 'record').mockResolvedValue()
})

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('lane_dispatch.dispatch_child — the launch record the stall detector ages from', () => {
	it('records a child-launch naming the issue once the child has started', async () => {
		launch.mockReturnValue({ kind: 'launched', pid: PID })

		const outcome = await lane_dispatch.dispatch_child(ISSUE)

		expect(outcome.kind).toBe('dispatched')
		expect(emit).toHaveBeenCalledExactlyOnceWith(
			run_event_stream.EVENT_KIND.CHILD_LAUNCH,
			`#${ISSUE} dispatched`,
			{ at: expect.any(Date) },
		)
	})

	it('records nothing when the launch started no child', async () => {
		launch.mockReturnValue({ kind: 'failed', note: SPAWN_FAILURE })

		const outcome = await lane_dispatch.dispatch_child(ISSUE)

		expect(outcome.kind).toBe('failed')
		expect(emit).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#3643: the lane ledger takes the dispatch too — `lane:stats` times a lane's
// implementation from it, and the capped stream would have dropped a period's earlier dispatches.
describe('lane_dispatch.dispatch_child — the dispatch the implementation is timed from', () => {
	it('records the dispatch in the lane ledger once the child has started', async () => {
		const record = vi.spyOn(lane_ledger_write, 'record_dispatch').mockResolvedValue()

		launch.mockReturnValue({ kind: 'launched', pid: PID })
		await lane_dispatch.dispatch_child(ISSUE)

		expect(record).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ issue: Number(ISSUE), reason: 'environment' }),
		)
	})

	it('records no dispatch when the launch started no child', async () => {
		const record = vi.spyOn(lane_ledger_write, 'record_dispatch').mockResolvedValue()

		launch.mockReturnValue({ kind: 'failed', note: SPAWN_FAILURE })
		await lane_dispatch.dispatch_child(ISSUE)

		expect(record).not.toHaveBeenCalled()
	})

	// joshuafolkken/kit#7775: the run's finish estimate is recorded with each started child.
	it('records the run estimate once the child has started', async () => {
		vi.spyOn(lane_ledger_write, 'record_dispatch').mockResolvedValue()
		launch.mockReturnValue({ kind: 'launched', pid: PID })
		await lane_dispatch.dispatch_child(ISSUE)

		expect(run_board_estimate_record.record).toHaveBeenCalledExactlyOnceWith(Number(ISSUE))
	})
})

// joshuafolkken/kit#4268: the lane's state record takes the start as a launch, named by the command that
// made it.
describe('lane_dispatch.dispatch_child — the lane state record', () => {
	it.each([
		['resumable', 'lane:dispatch'],
		['restart', 'lane:restart'],
	] as const)('records a %s start as a running launch by %s', async (start, command) => {
		const record = vi.spyOn(lane_state, 'record_change').mockResolvedValue(SKIPPED)

		launch.mockReturnValue({ kind: 'launched', pid: PID })
		await lane_dispatch.dispatch_child(ISSUE, start)

		expect(record).toHaveBeenCalledOnce()
		expect(record.mock.calls[0]?.[0]).toStrictEqual({
			issue: ISSUE,
			state: 'running',
			command,
			is_launch: true,
		})
	})

	// joshuafolkken/kit#4269: run:board reads the lane's events from the record's launch on, so a launch
	// event stamped before the record's launch fell out of them.
	it('stamps the record’s launch with the launch event’s instant', async () => {
		const record = vi.spyOn(lane_state, 'record_change').mockResolvedValue(SKIPPED)

		launch.mockReturnValue({ kind: 'launched', pid: PID })
		await lane_dispatch.dispatch_child(ISSUE)

		expect(record.mock.calls[0]?.[1]?.now).toBe(emit.mock.calls[0]?.[2]?.at)
	})

	it('records no state when the launch started no child', async () => {
		const record = vi.spyOn(lane_state, 'record_change').mockResolvedValue(SKIPPED)

		launch.mockReturnValue({ kind: 'failed', note: SPAWN_FAILURE })
		await lane_dispatch.dispatch_child(ISSUE)

		expect(record).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#4132: a park a person cleared by hand on GitHub left its record behind, and the
// re-dispatched child's stop then read as parked.
describe('lane_dispatch.dispatch_child — a park left by an earlier child', () => {
	it('clears the issue park record before the child starts', async () => {
		const clear = vi.spyOn(run_park, 'clear').mockReturnValue()

		launch.mockReturnValue({ kind: 'launched', pid: PID })
		await lane_dispatch.dispatch_child(ISSUE)

		expect(clear).toHaveBeenCalledExactlyOnceWith(ISSUE, LANE_DIRECTORY)
	})
})

// joshuafolkken/kit#3651: a plain terminal names no provider, so the child starts on the default — and
// the dispatch line is where the person who typed it reads that it did.
describe('lane_dispatch.describe — a dispatch on the default provider', () => {
	const DEFAULTED = 'defaulted to anthropic'

	it('says the provider was defaulted when nothing named one', async () => {
		vi.stubEnv('CLAUDE_CODE_SESSION_ID', '')
		vi.stubEnv(agent_role_profile.HANDED_PROVIDER_KEY, '')
		launch.mockReturnValue({ kind: 'launched', pid: PID })

		const outcome = await lane_dispatch.dispatch_child(ISSUE)

		expect(outcome.kind).toBe('dispatched')
		expect(lane_dispatch.describe(outcome, ISSUE)).toContain(DEFAULTED)
	})

	// A defaulted launch that starts nothing is where the default most needs saying: the note names a
	// Claude Code the person never asked for.
	it('says the provider was defaulted when the defaulted launch started no child', async () => {
		vi.stubEnv('CLAUDE_CODE_SESSION_ID', '')
		vi.stubEnv(agent_role_profile.HANDED_PROVIDER_KEY, '')
		launch.mockReturnValue({ kind: 'failed', note: SPAWN_FAILURE })

		const outcome = await lane_dispatch.dispatch_child(ISSUE)

		expect(outcome.kind).toBe('failed')
		expect(lane_dispatch.describe(outcome, ISSUE)).toContain(DEFAULTED)
	})

	it('says nothing of a default when a session named the provider', async () => {
		launch.mockReturnValue({ kind: 'launched', pid: PID })

		const outcome = await lane_dispatch.dispatch_child(ISSUE)

		expect(outcome.kind).toBe('dispatched')
		expect(lane_dispatch.describe(outcome, ISSUE)).not.toContain(DEFAULTED)
	})
})

describe('lane_dispatch.describe — the wait it hands the parent', () => {
	it('names the blocking lane:await in the background, never a poll', async () => {
		launch.mockReturnValue({ kind: 'launched', pid: PID })

		const message = lane_dispatch.describe(await lane_dispatch.dispatch_child(ISSUE), ISSUE)

		expect(message).toContain(`lane:await ${ISSUE}\` in the background`)
		expect(message).not.toContain('poll')
	})
})
