import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GIT_BINARY_KEY } from './constants'
import { git_checkpoint } from './git-checkpoint'
import { git_command } from './git-command'
import { git_fixture_workspace, type FixtureWorkspace } from './git-fixture-workspace'
import { git_spawn } from './git-spawn'

// Two producers checkpoint one `wip/<name>` from their own linked worktrees, against real git: what
// is asserted is where the ref ends up, a property of git rather than of an argument list.
const WORKSPACE_PREFIX = 'kit-git-checkpoint-'
const NAME = 'theme'
const WIP_REFERENCE = `refs/heads/wip/${NAME}`
const REMEDY = `run \`git merge wip/${NAME}\`, then`
const TIMEOUT_MS = 30_000
const MAIN = 'main'
const PRODUCER_A = 'a'
const PRODUCER_B = 'b'
const EMAIL = 'fixture@example.test'
const UPDATE_REF = 'update-ref'
const SHARED_FILE = 'shared.txt'
const EMPTY_COMMIT: ReadonlyArray<string> = ['commit', '--allow-empty', '--no-verify', '-m']
const IDENTITY: Readonly<Record<string, string>> = {
	GIT_AUTHOR_NAME: git_fixture_workspace.AUTHOR_NAME,
	GIT_AUTHOR_EMAIL: EMAIL,
	GIT_COMMITTER_NAME: git_fixture_workspace.AUTHOR_NAME,
	GIT_COMMITTER_EMAIL: EMAIL,
	GIT_CONFIG_COUNT: '3',
	GIT_CONFIG_KEY_0: 'commit.gpgsign',
	GIT_CONFIG_VALUE_0: 'false',
	GIT_CONFIG_KEY_1: 'maintenance.auto',
	GIT_CONFIG_VALUE_1: 'false',
	GIT_CONFIG_KEY_2: 'core.hooksPath',
	GIT_CONFIG_VALUE_2: '/dev/null',
}

const { git } = git_fixture_workspace
const fixture: FixtureWorkspace = {
	workspace: '',
	previous_cwd: '',
	restore_environment: undefined,
}

function tree_of(producer: string): string {
	return path.join(fixture.workspace, producer)
}

async function in_tree(producer: string, arguments_: ReadonlyArray<string>): Promise<string> {
	return await git(tree_of(producer), arguments_)
}

async function wip_tip(): Promise<string> {
	return await in_tree(MAIN, ['rev-parse', WIP_REFERENCE])
}

async function head_of(producer: string): Promise<string> {
	return await in_tree(producer, ['rev-parse', 'HEAD'])
}

async function contains(revision: string): Promise<boolean> {
	try {
		await in_tree(MAIN, ['merge-base', '--is-ancestor', revision, WIP_REFERENCE])

		return true
	} catch {
		return false
	}
}

// A producer edits a file of its own in its worktree and checkpoints it.
async function checkpoint(producer: string, file: string): Promise<number> {
	process.chdir(tree_of(producer))
	await writeFile(path.join(tree_of(producer), file), `${file}\n`)

	return await git_checkpoint.run([NAME, `edit ${file}`])
}

// A producer writes its own text into the file both producers edit, checkpoints, and gives its commit.
async function checkpoint_text(producer: string, text: string): Promise<string> {
	process.chdir(tree_of(producer))
	await writeFile(path.join(tree_of(producer), SHARED_FILE), `${text}\n`)
	await git_checkpoint.run([NAME, `edit ${SHARED_FILE}`])

	return await head_of(producer)
}

async function create_trees(): Promise<void> {
	await git(fixture.workspace, ['init', git_fixture_workspace.MAIN_BRANCH, MAIN])
	await in_tree(MAIN, [...EMPTY_COMMIT, 'base'])
	await in_tree(MAIN, ['worktree', 'add', '-b', 'a-lane', tree_of(PRODUCER_A)])
	await in_tree(MAIN, ['worktree', 'add', '-b', 'b-lane', tree_of(PRODUCER_B)])
}

beforeEach(async () => {
	Object.assign(fixture, git_fixture_workspace.open_workspace(WORKSPACE_PREFIX))
	for (const [key, value] of Object.entries(IDENTITY)) vi.stubEnv(key, value)
	vi.stubEnv(GIT_BINARY_KEY, '')
	vi.spyOn(git_command, 'get_default_branch').mockResolvedValue(MAIN)
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
	await create_trees()
}, TIMEOUT_MS)

afterEach(async () => {
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
	await git_fixture_workspace.close_workspace(fixture)
})

describe('git_checkpoint.run — moving wip/<name> forward', () => {
	it(
		'creates wip/<name> on the first checkpoint and fast-forwards it on the next',
		async () => {
			await expect(checkpoint(PRODUCER_A, 'a1.txt')).resolves.toBe(0)
			expect(await wip_tip()).toBe(await head_of(PRODUCER_A))

			await expect(checkpoint(PRODUCER_A, 'a2.txt')).resolves.toBe(0)
			expect(await wip_tip()).toBe(await head_of(PRODUCER_A))
		},
		TIMEOUT_MS,
	)
})

describe('git_checkpoint.run — a second producer on the same wip/<name>', () => {
	it(
		'refuses a diverged checkpoint with the remedy, keeps the ref and the commit',
		async () => {
			await checkpoint(PRODUCER_A, 'a.txt')
			const tip = await wip_tip()

			await expect(checkpoint(PRODUCER_B, 'b.txt')).resolves.toBe(1)
			expect(console.error).toHaveBeenCalledWith(
				expect.stringContaining(`wip/${NAME} has commits this worktree lacks`),
			)
			expect(console.error).toHaveBeenCalledWith(expect.stringContaining(REMEDY))
			expect(await wip_tip()).toBe(tip)
			expect(await in_tree(PRODUCER_B, ['log', '-1', '--format=%s'])).toBe(
				'WIP checkpoint: edit b.txt',
			)
		},
		TIMEOUT_MS,
	)

	it(
		'carries both producers once the refused one merges wip/<name> in and checkpoints again',
		async () => {
			await checkpoint(PRODUCER_A, 'a.txt')
			const a_commit = await wip_tip()

			await checkpoint(PRODUCER_B, 'b.txt')
			const b_commit = await head_of(PRODUCER_B)

			await in_tree(PRODUCER_B, ['merge', '--no-edit', `wip/${NAME}`])

			await expect(git_checkpoint.run([NAME, 'after the merge'])).resolves.toBe(0)
			expect(await wip_tip()).toBe(await head_of(PRODUCER_B))
			expect(await contains(a_commit)).toBe(true)
			expect(await contains(b_commit)).toBe(true)
		},
		TIMEOUT_MS,
	)
})

// Both producers edit one file; the refused one merges, conflicts and keeps its own side.
describe('git_checkpoint.run — a conflicted merge of wip/<name>', () => {
	it(
		'concludes a conflicted merge resolved to its own side, though nothing is left staged',
		async () => {
			const a_commit = await checkpoint_text(PRODUCER_A, 'a')
			const b_commit = await checkpoint_text(PRODUCER_B, 'b')

			await expect(in_tree(PRODUCER_B, ['merge', '--no-edit', `wip/${NAME}`])).rejects.toThrow()
			await in_tree(PRODUCER_B, ['checkout', '--ours', SHARED_FILE])
			await in_tree(PRODUCER_B, ['add', SHARED_FILE])

			await expect(git_checkpoint.run([NAME, 'conflict resolved'])).resolves.toBe(0)
			await expect(in_tree(PRODUCER_B, ['rev-parse', '--verify', 'MERGE_HEAD'])).rejects.toThrow()
			expect(await wip_tip()).toBe(await head_of(PRODUCER_B))
			expect(await contains(a_commit)).toBe(true)
			expect(await contains(b_commit)).toBe(true)
		},
		TIMEOUT_MS,
	)
})

// Another producer moves the ref between this checkpoint's read and its write.
describe('git_checkpoint.run — a lost compare-and-swap', () => {
	it(
		'refuses with the remedy and leaves the racing move in place',
		async () => {
			await checkpoint(PRODUCER_A, 'a1.txt')
			await in_tree(PRODUCER_B, [...EMPTY_COMMIT, 'race'])
			const racing = await head_of(PRODUCER_B)
			const { read } = git_spawn

			vi.spyOn(git_spawn, 'read').mockImplementation(async (arguments_, timeout_ms) => {
				if (arguments_[0] === UPDATE_REF) await in_tree(MAIN, [UPDATE_REF, WIP_REFERENCE, racing])

				return await read(arguments_, timeout_ms)
			})

			await expect(checkpoint(PRODUCER_A, 'a2.txt')).resolves.toBe(1)
			expect(console.error).toHaveBeenCalledWith(
				expect.stringContaining(`wip/${NAME} moved while this checkpoint ran`),
			)
			expect(console.error).toHaveBeenCalledWith(expect.stringContaining(REMEDY))
			expect(await wip_tip()).toBe(racing)
		},
		TIMEOUT_MS,
	)
})
