import { describe, expect, it, vi } from 'vitest'

vi.mock('#scripts/git/git-command', () => ({
	git_command: {
		branch_at: vi.fn(),
		checkout_at: vi.fn(),
		get_default_branch: vi.fn(),
		status: vi.fn(),
	},
}))
vi.mock('#scripts/discovery/git-directory', () => ({
	git_directory: { own_git_directory: vi.fn() },
}))
vi.mock('#scripts/run/hold/run-hold', () => ({
	run_hold: { hold_path: vi.fn(), read_hold: vi.fn() },
}))

const { git_command } = await import('#scripts/git/git-command')
const { git_directory } = await import('#scripts/discovery/git-directory')
const { run_hold } = await import('#scripts/run/hold/run-hold')
const { lane_primary_branch } = await import('./lane-primary-branch')

type HoldRead = ReturnType<typeof run_hold.read_hold>

const ROOT = '/repo/kit'
const BRANCH = '18-upgrade'

const HOLD = { issue: '12', taken_at: '2026-11-01T00:00:00.000Z', pid: 42 }
const FREE: HoldRead = { kind: 'free' }
const HELD: HoldRead = { kind: 'held', hold: HOLD }

function answer(on_branch: string, changes: string, read: HoldRead): void {
	vi.mocked(git_command.branch_at).mockResolvedValue(on_branch)
	vi.mocked(git_command.status).mockResolvedValue(changes)
	vi.mocked(git_command.get_default_branch).mockResolvedValue('main')
	vi.mocked(git_directory.own_git_directory).mockReturnValue('/repo/kit/.git')
	vi.mocked(run_hold.hold_path).mockReturnValue('/repo/kit/.git/hold')
	vi.mocked(run_hold.read_hold).mockReturnValue(read)
}

describe('lane_primary_branch.free_branch', () => {
	it('puts a clean, free primary checkout back on the default branch', async () => {
		answer(BRANCH, '', FREE)

		await lane_primary_branch.free_branch(ROOT, BRANCH)

		expect(git_command.checkout_at).toHaveBeenCalledWith(ROOT, 'main')
	})

	it('refuses without switching when the primary checkout has changes', async () => {
		answer(BRANCH, ' M file.ts', FREE)

		await expect(lane_primary_branch.free_branch(ROOT, BRANCH)).rejects.toThrow(
			'uncommitted changes',
		)
		expect(git_command.checkout_at).not.toHaveBeenCalled()
	})

	it('refuses without switching when the primary checkout is held, naming the recovery command', async () => {
		answer(BRANCH, '', HELD)

		await expect(lane_primary_branch.free_branch(ROOT, BRANCH)).rejects.toThrow(
			'josh run:release --force',
		)
		expect(git_command.checkout_at).not.toHaveBeenCalled()
	})

	it('reads a checkout with no git directory of its own as not held', async () => {
		answer(BRANCH, '', HELD)
		vi.mocked(git_directory.own_git_directory).mockReturnValue(undefined)

		await lane_primary_branch.free_branch(ROOT, BRANCH)

		expect(git_command.checkout_at).toHaveBeenCalledWith(ROOT, 'main')
	})

	it('leaves a primary checkout on another branch alone', async () => {
		answer('main', ' M file.ts', HELD)

		await lane_primary_branch.free_branch(ROOT, BRANCH)

		expect(git_command.checkout_at).not.toHaveBeenCalled()
	})
})
