import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./git-spawn', () => ({ git_spawn: { read: vi.fn(), with_output: vi.fn() } }))
vi.mock('./git-command', () => ({ git_command: { branch: vi.fn() } }))

const { git_checkpoint_reference } = await import('./git-checkpoint-reference')
const { git_spawn } = await import('./git-spawn')
const { git_command } = await import('./git-command')

const NAME = 'theme'
const KEPT_NAME = 'kept'
const TIP = 'a'.repeat(40)
const HEAD = 'b'.repeat(40)
const SHORT_HEAD = 'bbbbbbb'
const UPDATE_REF = 'update-ref'
const MERGE_BASE = 'merge-base'
const REFERENCE = 'refs/heads/wip/theme'
const KEPT = `the work stays committed on b-lane at ${SHORT_HEAD} and wip/theme was not moved`
const REMEDY = 'run `pnpm josh git:checkpoint theme "<what>"` again'
const MERGE = 'merge'
// The take-in merge carries a checkpoint subject, so the ship's tip guard still refuses its tip.
const MERGE_ARGUMENTS = ['-m', 'WIP checkpoint: take in wip/theme', 'wip/theme']

function answer(arguments_: ReadonlyArray<string>, tip: string | undefined): string {
	if (arguments_.at(-1) !== REFERENCE) return arguments_.includes('--short') ? SHORT_HEAD : HEAD
	if (tip === undefined) throw new Error('no ref')

	return tip
}

// `failing` names the git subcommands that exit non-zero; `tip` is what `wip/theme` resolves to.
function arrange(failing: ReadonlyArray<string>, tip: string | undefined): void {
	vi.mocked(git_command.branch).mockResolvedValue('b-lane')
	vi.mocked(git_spawn.with_output).mockResolvedValue()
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

describe('git_checkpoint_reference.take_in — bringing wip/<name> into this branch', () => {
	it('merges nothing when wip/<name> does not exist yet', async () => {
		arrange([], undefined)

		await git_checkpoint_reference.take_in(NAME)

		expect(git_spawn.with_output).not.toHaveBeenCalled()
	})

	it('merges nothing when HEAD already contains wip/<name>', async () => {
		arrange([], TIP)

		await git_checkpoint_reference.take_in(NAME)

		expect(git_spawn.with_output).not.toHaveBeenCalled()
	})

	it('merges wip/<name> in with lefthook skipped when HEAD lacks its commits', async () => {
		arrange([MERGE_BASE], TIP)

		await git_checkpoint_reference.take_in(NAME)

		expect(git_spawn.with_output).toHaveBeenCalledWith(
			MERGE,
			MERGE_ARGUMENTS,
			expect.objectContaining({ environment: { LEFTHOOK: '0' } }),
		)
	})

	it('stops on a conflict, naming the resolution and the re-run', async () => {
		arrange([MERGE_BASE], TIP)
		vi.mocked(git_spawn.with_output).mockRejectedValue(new Error('conflict'))

		await expect(git_checkpoint_reference.take_in(NAME)).rejects.toThrow(
			`merging wip/theme in stopped on a conflict; ${KEPT} — resolve the conflicted files, then ${REMEDY}`,
		)
	})
})

describe('git_checkpoint_reference.take_in — a merge failure that is not a conflict', () => {
	it('names a failure that left no MERGE_HEAD as no conflict to resolve', async () => {
		arrange([MERGE_BASE], TIP)
		vi.mocked(git_spawn.with_output).mockRejectedValue(new Error('timed out'))
		const read = vi.mocked(git_spawn.read).getMockImplementation()

		vi.mocked(git_spawn.read).mockImplementation(async (arguments_) => {
			if (arguments_.includes('MERGE_HEAD')) throw new Error('no merge')

			return await (read?.(arguments_) ?? '')
		})

		await expect(git_checkpoint_reference.take_in(NAME)).rejects.toThrow(
			`merging wip/theme in failed with no conflict to resolve; ${KEPT} — read the merge output above, then ${REMEDY}`,
		)
	})
})

// The branch kept is `wip/kept`; `wip/theme` is the other one consolidated into it.
describe('git_checkpoint_reference.take_in_other — consolidating another wip/<source>', () => {
	it('merges wip/<source> in when HEAD lacks its commits', async () => {
		arrange([MERGE_BASE], TIP)

		await git_checkpoint_reference.take_in_other(KEPT_NAME, NAME)

		expect(git_spawn.with_output).toHaveBeenCalledWith(MERGE, MERGE_ARGUMENTS, expect.anything())
	})

	it('refuses a wip/<source> that does not exist, naming the re-run on the kept branch', async () => {
		arrange([], undefined)

		await expect(git_checkpoint_reference.take_in_other(KEPT_NAME, NAME)).rejects.toThrow(
			`wip/theme does not exist; the work stays committed on b-lane at ${SHORT_HEAD} and wip/kept was not moved — name an existing branch, then run \`pnpm josh git:checkpoint kept "<what>"\` again`,
		)
		expect(git_spawn.with_output).not.toHaveBeenCalled()
	})
})
