import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
	pending: vi.fn(),
	returned: vi.fn(),
	final_read: vi.fn(),
	abandoned: vi.fn(),
	trace: vi.fn(),
	standing: vi.fn(),
	check: vi.fn(),
}))

vi.mock('#scripts/run/entry/run-open-pr', () => ({ run_open_pr: { is_pending: mocks.pending } }))
vi.mock('#scripts/run/entry/run-pr-return', () => ({
	run_pr_return: { read: mocks.returned, format: (value: unknown) => value },
}))
vi.mock('#scripts/review/review-final-round', () => ({
	review_final_round: { read: mocks.final_read },
}))
vi.mock('#scripts/run/hold/run-hold-owner', () => ({
	run_hold_owner: { is_abandoned: mocks.abandoned },
}))
vi.mock('#scripts/lane/lane-await', () => ({ lane_await: { other_process_trace: mocks.trace } }))
vi.mock('#scripts/review/review-reviewed-tree', () => ({
	review_reviewed_tree: { MOVEMENT: { UNSETTLED: 'unsettled' }, standing_here: mocks.standing },
}))
vi.mock('#scripts/review/review-record', () => ({ review_record: { check: mocks.check } }))

const { run_resume_reads } = await import('./run-resume-reads')
const { PROCESS_NONE } = await import('#scripts/run/liveness/run-liveness')

const ISSUE = '9290'

beforeEach(() => {
	for (const mock of Object.values(mocks)) mock.mockReset()
})

// joshuafolkken/kit#9290: the stage and the checked tree asked GitHub about the pull request twice.
describe('run_resume_reads.create — each record read once', () => {
	it('reads the pull request and its return once however often they are asked', async () => {
		mocks.pending.mockResolvedValue(true)
		mocks.returned.mockResolvedValue('red')
		const reads = run_resume_reads.create({ issue: ISSUE })

		await Promise.all([reads.is_pr_open(), reads.is_pr_open(), reads.returned()])
		await reads.returned()

		expect(mocks.pending).toHaveBeenCalledOnce()
		expect(mocks.returned).toHaveBeenCalledOnce()
	})

	it('reads the final-round mark once', () => {
		mocks.final_read.mockReturnValue('owed')
		const reads = run_resume_reads.create({ issue: ISSUE })

		expect([reads.final_round(), reads.final_round()]).toStrictEqual(['owed', 'owed'])
		expect(mocks.final_read).toHaveBeenCalledExactlyOnceWith(Number(ISSUE))
	})
})

describe('run_resume_reads.create — the owner', () => {
	it('reads a live owner without a hold, asking no process table', async () => {
		const reads = run_resume_reads.create({ issue: ISSUE })

		expect(await reads.is_owner_gone()).toBe(false)
		expect(mocks.trace).not.toHaveBeenCalled()
	})

	it('reads the owner gone once the hold and the process table both confirm it', async () => {
		mocks.abandoned.mockReturnValue(true)
		mocks.trace.mockResolvedValue(PROCESS_NONE)
		const reads = run_resume_reads.create({ issue: ISSUE, hold_target: '/hold' })

		expect(await reads.is_owner_gone()).toBe(true)
		expect(mocks.abandoned).toHaveBeenCalledWith('/hold', ISSUE)
	})
})

describe('run_resume_reads.create — the recorded review', () => {
	it('asks no record beside a tree that moved', async () => {
		mocks.standing.mockResolvedValue({ movement: 'unsettled' })

		expect(await run_resume_reads.create({ issue: ISSUE }).is_reviewed()).toBe(false)
		expect(mocks.check).not.toHaveBeenCalled()
	})

	it('counts the record beside a tree standing here', async () => {
		mocks.standing.mockResolvedValue({ movement: 'held' })
		mocks.check.mockResolvedValue({ status: 'ok' })

		expect(await run_resume_reads.create({ issue: ISSUE }).is_reviewed()).toBe(true)
	})
})
