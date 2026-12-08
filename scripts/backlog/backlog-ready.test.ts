import { josh_command } from '#scripts/josh/josh-run'
import { shared_cache_fixture } from '#scripts/josh/shared-cache-fixture'
import { lane_limit_cli } from '#scripts/lane/lane-limit-cli'
import { lane_limit_override } from '#scripts/lane/lane-limit-override'
import { lane_registry, type LaneInfo } from '#scripts/lane/lane-registry'
import { lane_snapshot_trace } from '#scripts/lane/lane-snapshot-trace'
import { lane_spent } from '#scripts/lane/lane-spent'
import { lane_state, type LaneStateRecord } from '#scripts/lane/lane-state'
import type { RunCarry } from '#scripts/run/carry/run-carry'
import { run_event_stream, type RunEvent } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_headless } from '#scripts/run/headless/run-headless'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backlog_next_shared } from './backlog-next-shared'
import { backlog_ready, type ReadyPorts } from './backlog-ready'

// joshuafolkken/kit#2452: a parent woken five times relayed each progress line without asking for the
// next issue while a runnable one sat idle beside free lanes.

const FREE = 4
const REPO = 'joshuafolkken/kit'
// joshuafolkken/kit#3099: the parent copies this line into its report, so each issue is a number-link.
const READY_LINE =
	'ready [#2445](https://github.com/joshuafolkken/kit/issues/2445) ' +
	'[#2446](https://github.com/joshuafolkken/kit/issues/2446) · free lanes 4'
const EARLY = '2026-09-23T12:00:00.000Z'

function ports(overrides: Partial<ReadyPorts> = {}): ReadyPorts {
	return {
		free_lane_count: async () => FREE,
		ready_issues: async () => ['2445', '2446'],
		...overrides,
	}
}

async function parent(): Promise<boolean> {
	return true
}

async function not_parent(): Promise<boolean> {
	return false
}

async function read_repo(): Promise<string | undefined> {
	return REPO
}

// Every lane's state record reads running: never a real one from a test.
function running_records(issues: ReadonlyArray<string>): Map<string, LaneStateRecord> {
	const changed_at = '2026-10-20T01:28:00.000Z'

	return new Map(
		issues.map((issue) => [issue, { issue, state: 'running', changed_at, changed_by: 'lane:run' }]),
	)
}

beforeEach(() => {
	vi.spyOn(lane_state, 'read_states').mockImplementation(async (issues) => running_records(issues))

	return shared_cache_fixture.isolate_shared_cache(backlog_next_shared.NEXT_CACHE)
})

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
})

describe('backlog_ready.ready_line', () => {
	it('names the runnable issues and the free lanes', () => {
		const line = backlog_ready.ready_line({ issues: ['2445', '2446'], free_lanes: FREE }, REPO)

		expect(line).toBe(READY_LINE)
	})

	it('keeps the plain number when the repository could not be read', () => {
		expect(backlog_ready.ready_line({ issues: ['2445'], free_lanes: FREE }, undefined)).toBe(
			'ready #2445 · free lanes 4',
		)
	})

	it('prints nothing with no runnable issue or no free lane', () => {
		expect(backlog_ready.ready_line({ issues: [], free_lanes: FREE }, REPO)).toBeUndefined()
		expect(backlog_ready.ready_line({ issues: ['2445'], free_lanes: 0 }, REPO)).toBeUndefined()
	})
})

describe('backlog_ready.read_ready', () => {
	it('skips the backlog read when no lane is free', async () => {
		const ready_issues = vi.fn(async () => ['2445'])
		const reading = await backlog_ready.read_ready(
			ports({ free_lane_count: async () => 0, ready_issues }),
		)

		expect(reading).toEqual({ issues: [], free_lanes: 0 })
		expect(ready_issues).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#3027: a zero here would leave the drive launching nothing and reporting nothing.
describe('backlog_ready.drive_free_lane_count', () => {
	it('throws on an unreadable lane limit instead of reading it as no free lane', async () => {
		// A live run's `lane:limit` override outranks the variable, so the test reads none.
		vi.spyOn(lane_limit_override, 'read_override').mockResolvedValue(undefined)
		vi.stubEnv('JOSH_LANE_LIMIT', 'abc')

		await expect(backlog_ready.drive_free_lane_count()).rejects.toThrow('JOSH_LANE_LIMIT')
	})
})

function record(invocation: string): RunCarry {
	return { invocation, started_at: EARLY, merged: 0, filed: 0, cuts: 0, failures: 0, outages: 0 }
}

function lane_of(issue: string, seat = 1): LaneInfo {
	return {
		issue,
		branch: `${issue}-lane`,
		directory: `/lanes/${issue}`,
		seat,
		development_port: undefined,
		preview_port: undefined,
		output: undefined,
		is_stranded: false,
	}
}

const LIMIT = 6
// Five lanes open under a limit of six: one is free.
const OPEN = ['3865', '3867', '3868', '3871', '3881'].map((issue, index) =>
	lane_of(issue, index + 1),
)

// joshuafolkken/kit#3893: the board said "no free lane" beside a `lane:limit` that printed free 1.
describe('backlog_ready.free_lanes_beside', () => {
	beforeEach(() => {
		vi.spyOn(lane_limit_override, 'read_override').mockResolvedValue(undefined)
		vi.spyOn(lane_registry, 'list_lanes').mockResolvedValue(OPEN)
		vi.spyOn(lane_spent, 'idle_lanes').mockReturnValue([])
	})

	it('answers the free count `lane:limit` prints', async () => {
		vi.stubEnv('JOSH_LANE_LIMIT', String(LIMIT))
		const info = vi.spyOn(console, 'info').mockReturnValue(undefined)

		await lane_limit_cli.run([])

		await expect(backlog_ready.free_lanes_beside(OPEN)).resolves.toBe(1)
		expect(info).toHaveBeenCalledWith(expect.stringMatching(/· free 1$/u))
	})

	it('answers nothing where the limit could not be read', async () => {
		vi.stubEnv('JOSH_LANE_LIMIT', 'abc')

		await expect(backlog_ready.free_lanes_beside(OPEN)).resolves.toBeUndefined()
	})
})

// joshuafolkken/kit#4107: a drain run's lane with no child in it filled the limit, and `run:board`
// drew `no free lane 4/4` beside three running children.
describe('backlog_ready.lane_use', () => {
	beforeEach(() => {
		vi.spyOn(lane_registry, 'list_lanes').mockResolvedValue(OPEN)
	})

	it('counts only the lanes whose child still works, while every open lane keeps its seat', async () => {
		// Each lane's child is probed with `pgrep`: never a real process from a test.
		vi.spyOn(lane_spent, 'idle_lanes').mockReturnValue(['3867', '3868'])

		await expect(backlog_ready.lane_use()).resolves.toStrictEqual({
			occupied: OPEN.length - ['3867', '3868'].length,
			seated: OPEN.length,
			seat_holders: OPEN.map((lane) => lane.issue),
			unknown: [],
		})
	})

	it('counts every open lane while every child works', async () => {
		vi.spyOn(lane_spent, 'idle_lanes').mockReturnValue([])

		await expect(backlog_ready.lane_use()).resolves.toStrictEqual({
			occupied: OPEN.length,
			seated: OPEN.length,
			seat_holders: OPEN.map((lane) => lane.issue),
			unknown: [],
		})
	})

	// joshuafolkken/kit#4466: the merge wait read from the snapshot must reach the count.
	it('frees the place of a lane whose ship waits on its merge, while it keeps its seat', async () => {
		vi.spyOn(lane_spent, 'idle_lanes').mockReturnValue([])
		vi.spyOn(lane_snapshot_trace, 'merge_waits_of').mockResolvedValue((issue) => issue === '3865')

		await expect(backlog_ready.lane_use()).resolves.toStrictEqual({
			occupied: OPEN.length - 1,
			seated: OPEN.length,
			seat_holders: OPEN.map((lane) => lane.issue),
			unknown: [],
		})
	})
})

// joshuafolkken/kit#4107: idle kept lanes filling every port seat must not shut out their resumes.
describe('backlog_ready.drive_limit_room', () => {
	beforeEach(() => {
		vi.spyOn(lane_limit_override, 'read_override').mockResolvedValue(undefined)
		vi.spyOn(lane_registry, 'list_lanes').mockResolvedValue(OPEN)
	})

	it('reads the limit less the working lanes, the seats the idle ones hold aside', async () => {
		vi.stubEnv('JOSH_LANE_LIMIT', String(OPEN.length))
		vi.spyOn(lane_spent, 'idle_lanes').mockReturnValue(['3867', '3868'])

		await expect(backlog_ready.drive_limit_room()).resolves.toBe(['3867', '3868'].length)
	})

	it('throws on an unreadable lane limit', async () => {
		vi.stubEnv('JOSH_LANE_LIMIT', 'abc')

		await expect(backlog_ready.drive_limit_room()).rejects.toThrow('JOSH_LANE_LIMIT')
	})
})

describe('backlog_ready.print_ready_line', () => {
	it('prints the ready line to the driving parent on a wake', async () => {
		const info = vi.spyOn(console, 'info').mockReturnValue(undefined)

		await backlog_ready.print_ready_line(ports(), parent, read_repo)

		expect(info).toHaveBeenCalledWith(READY_LINE)
	})

	it('prints nothing outside a backlogrun parent', async () => {
		const info = vi.spyOn(console, 'info').mockReturnValue(undefined)

		await backlog_ready.print_ready_line(ports(), not_parent, read_repo)

		expect(info).not.toHaveBeenCalled()
	})

	it('swallows a failed reading', async () => {
		const failing = ports({
			ready_issues: async () => {
				throw new Error('gh')
			},
		})

		await expect(
			backlog_ready.print_ready_line(failing, parent, read_repo),
		).resolves.toBeUndefined()
	})
})

// joshuafolkken/kit#2472: a `--only` run's work is its named list, so the pool is never its pick-up.
describe('backlog_ready.drains_pool', () => {
	it('drains the pool without a record, or under a run that is not --only', () => {
		expect(backlog_ready.drains_pool(undefined)).toBe(true)
		expect(backlog_ready.drains_pool(record('backlogrun #2447 --max 5'))).toBe(true)
	})

	it('never drains the pool under a --only run, over issues or an epic', () => {
		expect(backlog_ready.drains_pool(record('backlogrun #2447 #2462 --only'))).toBe(false)
		expect(backlog_ready.drains_pool(record('backlogrun #2400 --only'))).toBe(false)
	})
})

describe('backlog_ready.print_offer_hint', () => {
	it('hints the ask to the driving parent alone', async () => {
		const info = vi.spyOn(console, 'info').mockReturnValue(undefined)

		await backlog_ready.print_offer_hint(not_parent)
		expect(info).not.toHaveBeenCalled()

		await backlog_ready.print_offer_hint(parent)
		expect(info).toHaveBeenCalledWith(backlog_ready.OFFER_HINT)
	})
})

// joshuafolkken/kit#2503: the arrival probe reads the pool bounded, with stderr piped; the pick-up read
// is unchanged.
const TIMEOUT_MS = 30_000
const BACKLOG_NEXT = 'backlog:next'
const ANSWER = { code: 0, out: '2445' }

describe('backlog_ready.read_backlog_next', () => {
	beforeEach(() => {
		vi.spyOn(run_headless, 'current_carry').mockResolvedValue(undefined)
	})

	it('bounds the read and pipes stderr when given a timeout', async () => {
		const run = vi.spyOn(josh_command, 'josh_run').mockResolvedValue(ANSWER)

		await expect(backlog_ready.read_backlog_next(TIMEOUT_MS)).resolves.toEqual(ANSWER)
		expect(run).toHaveBeenCalledWith([BACKLOG_NEXT], {
			should_forward_stderr: false,
			timeout_ms: TIMEOUT_MS,
		})
	})

	it('keeps the pick-up read unbounded, with stderr forwarded', async () => {
		const run = vi.spyOn(josh_command, 'josh_run').mockResolvedValue(ANSWER)

		await expect(backlog_ready.ready_issues()).resolves.toEqual(['2445'])
		expect(run).toHaveBeenCalledWith([BACKLOG_NEXT], {
			should_forward_stderr: true,
			timeout_ms: undefined,
		})
	})
})

describe('backlog_ready.read_backlog_next — invocation exclusions', () => {
	// joshuafolkken/kit#4349: the stream is the repository's log, so an earlier run's merge is no exclusion.
	it("excludes only this invocation's merged children", async () => {
		const merge = run_event_stream.EVENT_KIND.MERGE
		const events: ReadonlyArray<RunEvent> = [
			{ pos: 1, at: '2026-09-22T12:00:00.000Z', kind: merge, text: '#2400 merged' },
			{ pos: 2, at: '2026-09-23T13:00:00.000Z', kind: merge, text: '#2445 merged' },
		]

		vi.spyOn(run_headless, 'current_carry').mockResolvedValue(record('backlogrun'))
		vi.spyOn(run_event_stream_emit, 'stream_target').mockResolvedValue('events.jsonl')
		vi.spyOn(run_event_stream, 'read_events').mockReturnValue(events)
		const run = vi.spyOn(josh_command, 'josh_run').mockResolvedValue(ANSWER)

		await backlog_ready.read_backlog_next(TIMEOUT_MS)

		expect(run).toHaveBeenCalledWith([BACKLOG_NEXT, '--exclude', '2445'], {
			should_forward_stderr: false,
			timeout_ms: TIMEOUT_MS,
		})
	})
})
