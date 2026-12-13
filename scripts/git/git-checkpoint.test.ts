import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./git-spawn', () => ({ git_spawn: { read: vi.fn(), with_output: vi.fn() } }))
vi.mock('./git-command', () => ({
	git_command: { branch: vi.fn(), get_default_branch: vi.fn() },
}))
vi.mock('./git-worktree', () => ({ git_worktree: { is_linked: vi.fn() } }))
vi.mock('./git-checkpoint-markers', () => ({
	git_checkpoint_markers: { refuse_unresolved: vi.fn() },
}))

const { git_checkpoint } = await import('./git-checkpoint')
const { git_checkpoint_markers } = await import('./git-checkpoint-markers')
const { git_spawn } = await import('./git-spawn')
const { git_command } = await import('./git-command')
const { git_worktree } = await import('./git-worktree')

const SHORT_SHA = 'abc1234'
const ARGV = ['theme', 'theme colors']
const UPDATE_REF = 'update-ref'
const COMMIT_ARGUMENTS = ['-m', 'WIP checkpoint: theme colors']

function arrange(linked: boolean, branch: string): void {
	vi.mocked(git_worktree.is_linked).mockResolvedValue(linked)
	vi.mocked(git_command.branch).mockResolvedValue(branch)
	vi.mocked(git_command.get_default_branch).mockResolvedValue('main')
	vi.mocked(git_spawn.read).mockResolvedValue(SHORT_SHA)
	vi.mocked(git_spawn.with_output).mockResolvedValue()
}

beforeEach(() => {
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
	vi.restoreAllMocks()
	vi.clearAllMocks()
})

describe('git_checkpoint.run — a checkpoint', () => {
	it('stages, commits with lefthook skipped and points wip/<name> at it', async () => {
		arrange(true, '9091-lane')

		await expect(git_checkpoint.run(ARGV)).resolves.toBe(0)
		expect(git_spawn.read).toHaveBeenCalledWith(['add', '-A'])
		expect(git_spawn.with_output).toHaveBeenCalledWith(
			'commit',
			COMMIT_ARGUMENTS,
			expect.objectContaining({ environment: { LEFTHOOK: '0' } }),
		)
		expect(git_spawn.read).toHaveBeenCalledWith([
			UPDATE_REF,
			'refs/heads/wip/theme',
			SHORT_SHA,
			SHORT_SHA,
		])
	})
})

describe('git_checkpoint.run — another branch taken in, and what stops the commit', () => {
	it('takes a named wip/<other> in too with --merge, before moving wip/<name>', async () => {
		arrange(true, '9091-lane')
		vi.mocked(git_spawn.read).mockImplementation(async (arguments_) => {
			if (arguments_[0] === 'merge-base') throw new Error('not an ancestor yet')

			return SHORT_SHA
		})

		await git_checkpoint.run([...ARGV, '--merge', 'docs'])

		expect(git_spawn.with_output).toHaveBeenCalledWith(
			'merge',
			['-m', 'WIP checkpoint: take in wip/docs', 'wip/docs'],
			expect.anything(),
		)
	})

	it('commits nothing while conflict markers remain', async () => {
		arrange(true, '9091-lane')
		vi.mocked(git_checkpoint_markers.refuse_unresolved).mockRejectedValueOnce(
			new Error('conflict markers remain in a.ts'),
		)

		await expect(git_checkpoint.run(ARGV)).resolves.toBe(1)
		expect(git_spawn.with_output).not.toHaveBeenCalled()
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining('a.ts'))
	})

	it('fails when the commit fails', async () => {
		arrange(true, '9091-lane')
		const reason = 'nothing to commit'

		vi.mocked(git_spawn.with_output).mockRejectedValue(new Error(reason))

		await expect(git_checkpoint.run(ARGV)).resolves.toBe(1)
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining(reason))
	})
})

describe('git_checkpoint.run — nothing staged', () => {
	it('commits nothing and still moves wip/<name>', async () => {
		arrange(true, '9091-lane')
		vi.mocked(git_spawn.read).mockImplementation(async (arguments_) => {
			if (arguments_[0] === 'diff') return ''
			if (arguments_.includes('MERGE_HEAD')) throw new Error('no merge')

			return SHORT_SHA
		})

		await expect(git_checkpoint.run(ARGV)).resolves.toBe(0)
		expect(git_spawn.with_output).not.toHaveBeenCalled()
		expect(git_spawn.read).toHaveBeenCalledWith(expect.arrayContaining([UPDATE_REF]))
	})

	it('concludes a merge resolved to this side, its staged diff empty', async () => {
		arrange(true, '9091-lane')
		vi.mocked(git_spawn.read).mockImplementation(async (arguments_) =>
			arguments_[0] === 'diff' ? '' : SHORT_SHA,
		)

		await expect(git_checkpoint.run(ARGV)).resolves.toBe(0)
		expect(git_spawn.with_output).toHaveBeenCalledWith(
			'commit',
			COMMIT_ARGUMENTS,
			expect.anything(),
		)
	})
})

describe('git_checkpoint.is_name', () => {
	it.each([
		['theme', true],
		['producer-brief', true],
		['a/b', false],
		['', false],
	])('reads %s as a work name: %s', (name, expected) => {
		expect(git_checkpoint.is_name(name)).toBe(expected)
	})
})

describe('git_checkpoint.run — refusals', () => {
	it.each([
		['outside a linked worktree', false, '9091-lane', 'not a linked worktree'],
		['on the default branch', true, 'main', 'the default branch'],
	])('refuses %s without touching the tree', async (_name, linked, branch, reason) => {
		arrange(linked, branch)

		await expect(git_checkpoint.run(ARGV)).resolves.toBe(1)
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining(reason))
		expect(git_spawn.read).not.toHaveBeenCalled()
	})

	it.each([
		['no arguments', []],
		['no description', ['theme']],
		['a blank description', ['theme', '  ']],
		['a name with a slash', ['a/b', 'x']],
		['an extra argument', ['theme', 'x', 'y']],
		['--merge without a branch', ['theme', 'x', '--merge']],
		['--merge with a slash', ['theme', 'x', '--merge', 'wip/docs']],
		['an argument after --merge', ['theme', 'x', '--merge', 'docs', 'y']],
	])('prints the usage, --merge among its options, for %s', async (_name, argv) => {
		arrange(true, '9091-lane')

		await expect(git_checkpoint.run(argv)).resolves.toBe(1)
		expect(console.error).toHaveBeenCalledWith(
			'usage: pnpm josh git:checkpoint <name> "<what>" [--merge <other>]',
		)
		expect(git_worktree.is_linked).not.toHaveBeenCalled()
	})
})
