import { rmSync } from 'node:fs'
import path from 'node:path'
import { stamp_file } from '#scripts/josh/stamp-file'
import type { LaneInfo } from '#scripts/lane/lane-registry'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_carry } from './run-carry'
import { run_carry_end } from './run-carry-end'
import { run_carry_ended } from './run-carry-ended'

const make_directory = temporary_directory('suite')

// joshuafolkken/kit#3708: the run's end, shared by `run:carry --end` and `josh backlogrun --stop` — and
// the one difference between them, whether a stop is announced.

vi.mock('./run-carry-stash', () => ({
	run_carry_stash: { report_orphans: vi.fn().mockResolvedValue(undefined) },
}))
vi.mock('#scripts/notify/telegram-notify', () => ({
	telegram_notify: { confirm: vi.fn().mockResolvedValue(true) },
}))
vi.mock('#scripts/run/merge/run-merge-collect', () => ({
	run_merge_collect: { collect_merged: vi.fn().mockResolvedValue(undefined) },
}))

vi.mock('#scripts/backlog/backlog-drive-adopt', () => ({
	backlog_drive_adopt: { active_lanes: vi.fn().mockResolvedValue([]) },
}))

const { telegram_notify } = await import('#scripts/notify/telegram-notify')
const { backlog_drive_adopt } = await import('#scripts/backlog/backlog-drive-adopt')
const active_lanes = vi.mocked(backlog_drive_adopt.active_lanes)
const confirm = vi.mocked(telegram_notify.confirm)

const scratch = make_directory('run-carry-end-test-')
const REPOSITORY = path.join(scratch, 'repository.git')
const INVOCATION = 'backlogrun --max 5'
const REASON = 'stopped by a person'
const NOW = new Date('2026-10-12T09:00:00.000Z')

const RUNNING_LANE: LaneInfo = {
	issue: '9208',
	branch: '9208-lane',
	directory: '/lanes/9208',
	seat: 1,
	development_port: 5173,
	preview_port: 4173,
	output: undefined,
	is_stranded: false,
}

function carry_target(): string {
	return run_carry.carry_path(REPOSITORY)
}

function begin(): void {
	stamp_file.write_stamp(carry_target(), run_carry.fresh_carry(INVOCATION, {}, NOW))
}

beforeEach(() => {
	confirm.mockClear()
	active_lanes.mockReset()
	active_lanes.mockResolvedValue([])
	run_carry.end_carry(carry_target())
})

afterAll(() => {
	run_carry.end_carry(carry_target())
	rmSync(run_carry_ended.ended_path(REPOSITORY), { force: true })
})

describe('run_carry_end.end_run', () => {
	it('removes the record, hands back what it held and keeps it as the stopped run', async () => {
		begin()

		const read = await run_carry_end.end_run(REPOSITORY, { stopped: REASON, is_announced: false })

		expect(read).toMatchObject({ kind: 'carried', carry: { invocation: INVOCATION } })
		expect(run_carry.read_carry(carry_target()).kind).toBe('none')
		expect(run_carry_ended.read_ended(run_carry_ended.ended_path(REPOSITORY))).toMatchObject({
			invocation: INVOCATION,
			stopped: REASON,
		})
	})

	it('pushes no confirmation for a stop that is not announced', async () => {
		begin()
		await run_carry_end.end_run(REPOSITORY, { stopped: REASON, is_announced: false })

		expect(confirm).not.toHaveBeenCalled()
	})

	it('pushes one confirmation for an announced stop, and none for the second end', async () => {
		begin()
		await run_carry_end.end_run(REPOSITORY, { stopped: REASON, is_announced: true })
		await run_carry_end.end_run(REPOSITORY, { stopped: REASON, is_announced: true })

		expect(confirm).toHaveBeenCalledOnce()
	})

	it('ends a stop even while the run has a lane running', async () => {
		begin()
		active_lanes.mockResolvedValueOnce([RUNNING_LANE])

		const read = await run_carry_end.end_run(REPOSITORY, { stopped: REASON, is_announced: false })

		expect(read.kind).toBe('carried')
		expect(run_carry.read_carry(carry_target()).kind).toBe('none')
	})

	it('answers none where there is no record to end', async () => {
		const read = await run_carry_end.end_run(REPOSITORY, { stopped: REASON, is_announced: true })

		expect(read.kind).toBe('none')
		expect(confirm).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#9208: a clean end while the run's own lanes ran left their merges uncounted.
describe('run_carry_end.running_refusal', () => {
	it('refuses while a lane runs, naming it and lane:await, and keeps the record', async () => {
		begin()
		active_lanes.mockResolvedValueOnce([RUNNING_LANE])

		const refusal = await run_carry_end.running_refusal(REPOSITORY)

		expect(refusal).toContain('#9208')
		expect(refusal).toContain('pnpm josh lane:await')
		expect(run_carry.read_carry(carry_target()).kind).toBe('carried')
	})

	it('lets the end through when no lane runs', async () => {
		begin()

		await expect(run_carry_end.running_refusal(REPOSITORY)).resolves.toBeUndefined()
	})

	it('fails open when the running lanes cannot be read', async () => {
		begin()
		active_lanes.mockRejectedValueOnce(new Error('no registry'))
		vi.spyOn(console, 'error').mockReturnValueOnce()

		await expect(run_carry_end.running_refusal(REPOSITORY)).resolves.toBeUndefined()
	})

	it('asks nothing of the lanes when no run is carried', async () => {
		await expect(run_carry_end.running_refusal(REPOSITORY)).resolves.toBeUndefined()
		expect(active_lanes).not.toHaveBeenCalled()
	})
})
