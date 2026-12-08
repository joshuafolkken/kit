import { git_stash, type StashEntry } from '#scripts/git/stash/git-stash'
import { lane_launch_cli } from '#scripts/lane/lane-launch-cli'
import { run_carry } from '#scripts/run/carry/run-carry'
import { run_event_setup } from '#scripts/run/event/run-event-setup'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_startup } from '#scripts/run/startup/run-startup'
import type { StartupEntry } from '#scripts/run/startup/run-startup-schema'
import { run_startup_store } from '#scripts/run/startup/run-startup-store'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backlog_drive_holder } from './backlog-drive-holder'
import { backlog_drive_launch } from './backlog-drive-launch'
import { backlog_drive_owner } from './backlog-drive-owner'
import { backlog_drive_split_unit } from './backlog-drive-split-unit'
import { backlog_measure_close } from './backlog-measure-close'

const OWNER = '4242'
const FIRST = '3300'
const SECOND = '3301'
const LOST_OWNER = 'no longer owns'
const CARRY = run_carry.fresh_carry('backlogrun', run_carry.NO_OWNER, new Date(0))
const MESSAGE = backlog_drive_launch.LATEST_STASH_MESSAGE
const LATEST: StashEntry = { selector: 'stash@{0}', subject: `On main: ${MESSAGE}` }
const OTHER: StashEntry = { selector: 'stash@{1}', subject: 'On 3200-lane: 3200: parked' }
const DUPLICATE: StashEntry = { selector: 'stash@{2}', subject: `On main: ${MESSAGE}` }

it('records distinct measurement and split phases without adding launches or ownership checks', async () => {
	const rows: Array<StartupEntry> = []

	vi.spyOn(run_startup_store, 'record').mockImplementation(async (row) => {
		rows.push(row)
	})
	vi.spyOn(git_stash, 'list').mockResolvedValue([])

	await run_startup.within(
		{ run: 'run', attempt: 'attempt' },
		async () => await backlog_drive_launch.launch(FIRST, OWNER),
	)

	expect(rows.filter((row) => row.edge === 'start').map((row) => row.phase)).toEqual([
		'launch',
		'measurement',
		'split assessment',
	])
	expect(backlog_drive_owner.assert_current).toHaveBeenCalledTimes(2)
	expect(lane_launch_cli.launch_ready_lane).toHaveBeenCalledOnce()
})

// The stack each `git_stash.list` call answers in turn, then an empty one. A launch reads it twice:
// for its own Issue stash (joshuafolkken/kit#9441), then for the shared one.
function stack_reads(reads: ReadonlyArray<Array<StashEntry>>): void {
	const queue = [...reads]

	vi.spyOn(git_stash, 'list').mockImplementation(async () => queue.shift() ?? [])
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

// joshuafolkken/kit#9576: the park the driver writes for a refused launch names the refusal.
describe('backlog_drive_launch.refusal_detail', () => {
	it('keeps a refused launch’s detail until the issue’s next launch succeeds', async () => {
		const detail = 'josh.worker: claude-fable-5-2 is a consultation model'

		vi.spyOn(git_stash, 'list').mockResolvedValue([])
		vi.mocked(lane_launch_cli.launch_ready_lane).mockResolvedValueOnce({ kind: 'failed', detail })
		await backlog_drive_launch.launch(SECOND, OWNER)

		expect(backlog_drive_launch.refusal_detail(SECOND)).toBe(detail)

		await backlog_drive_launch.launch(SECOND, OWNER)

		expect(backlog_drive_launch.refusal_detail(SECOND)).toBeUndefined()
	})
})

// joshuafolkken/kit#9104: an issue another run holds takes no second worker.
describe('backlog_drive_launch.launch — an issue another run holds', () => {
	it('answers held without opening a lane and names the holder in the stage', async () => {
		const reason = 'a run in the primary checkout (pid 7) holds it'

		vi.mocked(backlog_drive_holder.holder).mockResolvedValue(reason)

		await expect(backlog_drive_launch.launch(FIRST, OWNER)).resolves.toBe('held')
		expect(backlog_drive_holder.holder).toHaveBeenCalledWith(FIRST)
		expect(lane_launch_cli.launch_ready_lane).not.toHaveBeenCalled()
		expect(String(vi.mocked(run_event_setup.emit).mock.calls.at(-1)?.[0])).toContain(reason)
	})

	it('asks no holder for an issue the split-only unit split', async () => {
		vi.mocked(backlog_drive_split_unit.run).mockResolvedValue('split')

		await backlog_drive_launch.launch(FIRST, OWNER)
		expect(backlog_drive_holder.holder).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#7182: an issue over the size bar goes to its split-only unit before any lane.
describe('backlog_drive_launch.launch — the split-only unit', () => {
	it('answers split without opening a lane or a stage when the unit split the issue', async () => {
		vi.mocked(backlog_drive_split_unit.run).mockResolvedValue('split')

		await expect(backlog_drive_launch.launch(FIRST, OWNER)).resolves.toBe('split')
		expect(backlog_drive_split_unit.run).toHaveBeenCalledWith(FIRST)
		expect(lane_launch_cli.launch_ready_lane).not.toHaveBeenCalled()
		expect(run_event_setup.emit).not.toHaveBeenCalled()
	})

	it('opens the lane when the unit answers launch', async () => {
		await expect(backlog_drive_launch.launch(FIRST, OWNER)).resolves.toBe('launched')
		expect(lane_launch_cli.launch_ready_lane).toHaveBeenCalledOnce()
	})

	it('opens no lane when the driver lost its owner while the unit ran', async () => {
		vi.mocked(backlog_drive_owner.assert_current)
			.mockResolvedValueOnce(CARRY)
			.mockRejectedValueOnce(new Error(LOST_OWNER))

		await expect(backlog_drive_launch.launch(FIRST, OWNER)).rejects.toThrow(LOST_OWNER)
		expect(backlog_drive_split_unit.run).toHaveBeenCalledWith(FIRST)
		expect(lane_launch_cli.launch_ready_lane).not.toHaveBeenCalled()
		expect(run_event_setup.emit).not.toHaveBeenCalled()
	})

	it('runs no unit for a measured close', async () => {
		vi.mocked(backlog_measure_close.outcome).mockResolvedValue('closed')

		await backlog_drive_launch.launch(FIRST, OWNER)
		expect(backlog_drive_split_unit.run).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#4621: an issue its measurement declaration closed takes no lane.
describe('backlog_drive_launch.launch — a measured close', () => {
	it('answers measured without opening a lane or a stage', async () => {
		vi.mocked(backlog_measure_close.outcome).mockResolvedValue('closed')

		await expect(backlog_drive_launch.launch(FIRST, OWNER)).resolves.toBe('measured')
		expect(backlog_measure_close.outcome).toHaveBeenCalledWith(FIRST)
		expect(lane_launch_cli.launch_ready_lane).not.toHaveBeenCalled()
		expect(run_event_setup.emit).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#6503: an issue whose declaration has no sample yet waits without a lane.
describe('backlog_drive_launch.launch — no sample yet', () => {
	it('answers unsampled without opening a lane or a stage', async () => {
		const rows: Array<StartupEntry> = []

		vi.spyOn(run_startup_store, 'record').mockImplementation(async (row) => {
			rows.push(row)
		})
		vi.mocked(backlog_measure_close.outcome).mockResolvedValue('wait')

		await expect(
			run_startup.within(
				{ run: 'run', attempt: 'unsampled' },
				async () => await backlog_drive_launch.launch(FIRST, OWNER),
			),
		).resolves.toBe('unsampled')
		expect(rows.filter((row) => row.edge === 'waiting').map((row) => row.phase)).toEqual([
			'measurement',
			'launch',
		])
		expect(lane_launch_cli.launch_ready_lane).not.toHaveBeenCalled()
		expect(run_event_setup.emit).not.toHaveBeenCalled()
	})
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('backlog_drive_launch.launch', () => {
	it('passes the josh latest stash to the lane when it is on the stack', async () => {
		vi.spyOn(git_stash, 'list').mockResolvedValue([OTHER, LATEST])

		await expect(backlog_drive_launch.launch(FIRST, OWNER)).resolves.toBe('launched')
		expect(lane_launch_cli.launch_ready_lane).toHaveBeenCalledWith({ issue: FIRST, stash: MESSAGE })
	})

	it('launches without a stash when none was pushed', async () => {
		vi.spyOn(git_stash, 'list').mockResolvedValue([OTHER])

		await backlog_drive_launch.launch(FIRST, OWNER)

		expect(launched_with()).toStrictEqual([undefined])
	})

	it('launches the second lane without a stash once the first popped it', async () => {
		stack_reads([[LATEST], [LATEST]])

		await backlog_drive_launch.launch(FIRST, OWNER)
		await backlog_drive_launch.launch(SECOND, OWNER)

		expect(launched_with()).toStrictEqual([MESSAGE, undefined])
	})

	// joshuafolkken/kit#5519: a pass launches side by side, before either lane has popped the stash.
	it('gives the stash to one of two lanes launched at once', async () => {
		vi.spyOn(git_stash, 'list').mockResolvedValue([LATEST])

		await Promise.all([
			backlog_drive_launch.launch(FIRST, OWNER),
			backlog_drive_launch.launch(SECOND, OWNER),
		])

		expect(launched_with().filter((stash) => stash === MESSAGE)).toHaveLength(1)
	})

	it('refuses before reading the stash when the driver lost its owner', async () => {
		const list = vi.spyOn(git_stash, 'list').mockResolvedValue([LATEST])

		vi.mocked(backlog_drive_owner.assert_current).mockRejectedValue(new Error(LOST_OWNER))

		await expect(backlog_drive_launch.launch(FIRST, OWNER)).rejects.toThrow(LOST_OWNER)
		expect(list).not.toHaveBeenCalled()
		expect(lane_launch_cli.launch_ready_lane).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#3696: the lane opening is a stage `run:board` draws, for every child the run launches.
describe('backlog_drive_launch.launch setup stage', () => {
	it('says which lane it is opening before it launches it', async () => {
		vi.spyOn(git_stash, 'list').mockResolvedValue([])
		const emit = vi.mocked(run_event_setup.emit)

		await backlog_drive_launch.launch(FIRST, OWNER)
		await backlog_drive_launch.launch(SECOND, OWNER)

		expect(emit.mock.calls).toStrictEqual([[`opening lane #${FIRST}`], [`opening lane #${SECOND}`]])
		expect(emit.mock.invocationCallOrder[0]).toBeLessThan(
			vi.mocked(lane_launch_cli.launch_ready_lane).mock.invocationCallOrder[0] ?? 0,
		)
	})

	it.each(['unopened', 'failed'] as const)('ends an %s launch with a stage', async (kind) => {
		vi.spyOn(git_stash, 'list').mockResolvedValue([])
		vi.mocked(lane_launch_cli.launch_ready_lane).mockResolvedValue({ kind })

		await expect(backlog_drive_launch.launch(FIRST, OWNER)).resolves.toBe(kind)
		expect(run_event_setup.emit).toHaveBeenLastCalledWith(`no child launched #${FIRST}`)
	})

	it('says nothing once the driver lost its owner', async () => {
		vi.mocked(backlog_drive_owner.assert_current).mockRejectedValue(new Error(LOST_OWNER))

		await expect(backlog_drive_launch.launch(FIRST, OWNER)).rejects.toThrow(LOST_OWNER)
		expect(run_event_setup.emit).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#6551: the refusal's stage keeps why, on the event's one line.
describe('backlog_drive_launch.launch refusal detail', () => {
	it.each(['unopened', 'failed'] as const)('records an %s launch’s detail', async (kind) => {
		vi.spyOn(git_stash, 'list').mockResolvedValue([])
		const detail = 'lane:open refused:\n  pool  is full'

		vi.mocked(lane_launch_cli.launch_ready_lane).mockResolvedValue({ kind, detail })

		await expect(backlog_drive_launch.launch(FIRST, OWNER)).resolves.toBe(kind)
		expect(run_event_setup.emit).toHaveBeenLastCalledWith(
			`no child launched #${FIRST}: lane:open refused: pool is full`,
		)
	})

	it('caps a long detail so the board header stays one short line', async () => {
		vi.spyOn(git_stash, 'list').mockResolvedValue([])
		const limit = 200

		vi.mocked(lane_launch_cli.launch_ready_lane).mockResolvedValue({
			kind: 'failed',
			detail: 'x'.repeat(limit + 1),
		})

		await backlog_drive_launch.launch(FIRST, OWNER)

		expect(run_event_setup.emit).toHaveBeenLastCalledWith(
			`no child launched #${FIRST}: ${'x'.repeat(limit)}…`,
		)
	})

	it.each([{ kind: 'launched', pid: '1' }, { kind: 'waiting' }] as const)(
		'records no refusal for a $kind launch',
		async (outcome) => {
			vi.spyOn(git_stash, 'list').mockResolvedValue([])
			vi.mocked(lane_launch_cli.launch_ready_lane).mockResolvedValue(outcome)

			await backlog_drive_launch.launch(FIRST, OWNER)

			expect(run_event_setup.emit).toHaveBeenLastCalledWith(`opening lane #${FIRST}`)
		},
	)
})

describe('backlog_drive_launch.launch with two stashes under the message', () => {
	it('does not guess between them and says so', async () => {
		vi.spyOn(git_stash, 'list').mockResolvedValue([LATEST, DUPLICATE])
		const warn = vi.spyOn(console, 'error').mockImplementation(() => undefined)

		await backlog_drive_launch.launch(FIRST, OWNER)

		expect(launched_with()).toStrictEqual([undefined])
		expect(warn).toHaveBeenCalledWith(expect.stringContaining(DUPLICATE.selector))
	})

	it('stays quiet when only one is on the stack', async () => {
		vi.spyOn(git_stash, 'list').mockResolvedValue([LATEST])
		const warn = vi.spyOn(console, 'error').mockImplementation(() => undefined)

		await backlog_drive_launch.launch(FIRST, OWNER)

		expect(warn).not.toHaveBeenCalled()
	})
})
