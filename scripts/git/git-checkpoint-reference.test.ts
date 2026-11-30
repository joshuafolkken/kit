import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./git-spawn', () => ({ git_spawn: { read: vi.fn() } }))
vi.mock('./git-command', () => ({ git_command: { branch: vi.fn() } }))

const { git_checkpoint_reference } = await import('./git-checkpoint-reference')
const { git_spawn } = await import('./git-spawn')
const { git_command } = await import('./git-command')

const NAME = 'theme'
const TIP = 'a'.repeat(40)
const HEAD = 'b'.repeat(40)
const SHORT_HEAD = 'bbbbbbb'
const UPDATE_REF = 'update-ref'
const MERGE_BASE = 'merge-base'
const REFERENCE = 'refs/heads/wip/theme'
const KEPT = `the work stays committed on b-lane at ${SHORT_HEAD} and wip/theme was not moved`
const REMEDY = 'run `git merge wip/theme`, then `pnpm josh git:checkpoint theme "<what>"` again'

function answer(arguments_: ReadonlyArray<string>, tip: string | undefined): string {
	if (arguments_.at(-1) !== REFERENCE) return arguments_.includes('--short') ? SHORT_HEAD : HEAD
	if (tip === undefined) throw new Error('no ref')

	return tip
}

// `failing` names the git subcommands that exit non-zero; `tip` is what `wip/theme` resolves to.
function arrange(failing: ReadonlyArray<string>, tip: string | undefined): void {
	vi.mocked(git_command.branch).mockResolvedValue('b-lane')
	vi.mocked(git_spawn.read).mockImplementation(async (arguments_) => {
		if (failing.includes(arguments_[0] ?? '')) throw new Error('git failed')

		return answer(arguments_, tip)
	})
}

afterEach(() => {
	vi.clearAllMocks()
})

describe('git_checkpoint_reference.advance — moving wip/<name>', () => {
	it('creates wip/<name> with the old value that requires it absent', async () => {
		arrange([], undefined)

		await git_checkpoint_reference.advance(NAME)

		expect(git_spawn.read).toHaveBeenCalledWith([UPDATE_REF, REFERENCE, HEAD, ''])
	})

	it('moves wip/<name> by compare-and-swap from its current tip', async () => {
		arrange([], TIP)

		await git_checkpoint_reference.advance(NAME)

		expect(git_spawn.read).toHaveBeenCalledWith([MERGE_BASE, '--is-ancestor', TIP, 'HEAD'])
		expect(git_spawn.read).toHaveBeenCalledWith([UPDATE_REF, REFERENCE, HEAD, TIP])
	})
})

describe('git_checkpoint_reference.advance — refusals', () => {
	it('refuses a tip HEAD does not contain, before any write', async () => {
		arrange([MERGE_BASE], TIP)

		await expect(git_checkpoint_reference.advance(NAME)).rejects.toThrow(
			`wip/theme has commits this worktree lacks; ${KEPT} — ${REMEDY}`,
		)
		expect(git_spawn.read).not.toHaveBeenCalledWith(expect.arrayContaining([UPDATE_REF]))
	})

	it('refuses a lost compare-and-swap with the same remedy', async () => {
		arrange([UPDATE_REF], TIP)

		await expect(git_checkpoint_reference.advance(NAME)).rejects.toThrow(
			`wip/theme moved while this checkpoint ran; ${KEPT} — ${REMEDY}`,
		)
	})
})
