import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
	green: vi.fn(),
	tree: vi.fn(),
	branch: vi.fn(),
	repository: vi.fn(),
	check: vi.fn(),
	standing: vi.fn(),
	result: vi.fn(),
	pending: vi.fn(),
	returned: vi.fn(),
	unanswered: vi.fn(),
}))

vi.mock('#scripts/gate/gate-skip', () => ({ gate_skip: { reusable_green_gate: mocks.green } }))
vi.mock('#scripts/gate/gate-tree', () => ({ gate_tree: { read_gate_tree: mocks.tree } }))
vi.mock('#scripts/git/git-command', () => ({ git_command: { branch: mocks.branch } }))
vi.mock('#scripts/git/git-common-directory', () => ({
	git_common_directory: { repository: mocks.repository },
}))
vi.mock('#scripts/review/review-record', () => ({ review_record: { check: mocks.check } }))
vi.mock('#scripts/review/review-reviewed-tree', () => ({
	review_reviewed_tree: {
		MOVEMENT: { UNSETTLED: 'unsettled' },
		standing_here: mocks.standing,
	},
}))
vi.mock('#scripts/review/review-round-one-closure', () => ({
	review_round_one_closure: { has_unanswered: mocks.unanswered },
}))
vi.mock('#scripts/run/ship/run-ship-detach', () => ({
	run_ship_detach: { LAUNCH_ID_KEY: 'TEST_LAUNCH_ID', read_result: mocks.result },
}))
vi.mock('#scripts/run/entry/run-open-pr', () => ({ run_open_pr: { is_pending: mocks.pending } }))
vi.mock('#scripts/run/entry/run-pr-return', () => ({
	run_pr_return: { read: mocks.returned, format: (value: unknown) => value },
}))

const { run_step_evidence } = await import('./run-step-evidence')

const ISSUE = '9267'
const BRANCH = `${ISSUE}-lane`
const TREE = { files: { 'a.ts': 'digest' }, base: 'base' }
const GREEN = { at: 'now' }

beforeEach(() => {
	vi.unstubAllEnvs()
	for (const mock of Object.values(mocks)) mock.mockReset()

	mocks.repository.mockReturnValue('/repo/.git')
	mocks.branch.mockResolvedValue(BRANCH)
	mocks.tree.mockResolvedValue(TREE)
	mocks.standing.mockResolvedValue({ movement: 'unsettled' })
	mocks.check.mockResolvedValue({ status: 'ok' })
	mocks.pending.mockResolvedValue(false)
	mocks.unanswered.mockResolvedValue(false)
})

describe('run_step_evidence.read — a recorded finding still to fix', () => {
	beforeEach(() => {
		mocks.unanswered.mockResolvedValue(true)
	})

	it('answers nothing on a tree that passed the gate', async () => {
		mocks.green.mockReturnValue(GREEN)

		expect(await run_step_evidence.read(ISSUE)).toBeUndefined()
		expect(mocks.unanswered).toHaveBeenCalledWith(Number(ISSUE))
	})

	it('answers nothing on a tree a recorded review stands on', async () => {
		mocks.standing.mockResolvedValue({ movement: 'held' })

		expect(await run_step_evidence.read(ISSUE)).toBeUndefined()
		expect(mocks.unanswered).toHaveBeenCalledWith(Number(ISSUE))
	})
})

describe('run_step_evidence.read — a checked tree', () => {
	it('answers gate where this tree passed the gate', async () => {
		mocks.green.mockReturnValue(GREEN)

		expect(await run_step_evidence.read(ISSUE)).toBe('gate')
		expect(mocks.green).toHaveBeenCalledWith(TREE.files, TREE.base)
	})

	it('answers gate where a recorded review still stands on this tree', async () => {
		mocks.standing.mockResolvedValue({ movement: 'held' })

		expect(await run_step_evidence.read(ISSUE)).toBe('gate')
		expect(mocks.check).toHaveBeenCalledWith(Number(ISSUE))
	})

	it('answers nothing where the reviewed tree stands but no round is recorded', async () => {
		mocks.standing.mockResolvedValue({ movement: 'held' })
		mocks.check.mockResolvedValue({ status: 'missing' })

		expect(await run_step_evidence.read(ISSUE)).toBeUndefined()
	})
})

describe('run_step_evidence.read — evidence that is not this tree’s', () => {
	// The issue-keyed records alone are an earlier lane's: its round and its finished ship both match.
	it('answers nothing for an earlier lane’s round and ship result', async () => {
		mocks.result.mockReturnValue({ result: 'done', launch_id: 'earlier' })

		expect(await run_step_evidence.read(ISSUE)).toBeUndefined()
		expect(mocks.check).not.toHaveBeenCalled()
	})

	it('answers nothing on another issue’s branch', async () => {
		mocks.green.mockReturnValue(GREEN)
		mocks.branch.mockResolvedValue('9268-lane')

		expect(await run_step_evidence.read(ISSUE)).toBeUndefined()
	})

	it('answers nothing where the pull request came back for a fix', async () => {
		mocks.green.mockReturnValue(GREEN)
		mocks.pending.mockResolvedValue(true)
		mocks.returned.mockResolvedValue('red required check: CI / test')

		expect(await run_step_evidence.read(ISSUE)).toBeUndefined()
	})

	it('answers nothing where a read fails', async () => {
		mocks.tree.mockRejectedValue(new Error('git unavailable'))

		expect(await run_step_evidence.read(ISSUE)).toBeUndefined()
	})
})

describe('run_step_evidence.read — a running ship', () => {
	beforeEach(() => {
		mocks.result.mockReturnValue({ result: 'running', launch_id: 'launch' })
	})

	it('answers wait while the ship runs', async () => {
		expect(await run_step_evidence.read(ISSUE)).toBe('wait')
	})

	it('never has the ship’s own process wait for the ship', async () => {
		vi.stubEnv('TEST_LAUNCH_ID', 'launch')

		expect(await run_step_evidence.read(ISSUE)).toBeUndefined()
	})
})
