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
const OTHER = 'other'
const CONSOLIDATE = [NAME, 'consolidate', '--merge', OTHER]
const WIP_REFERENCE = `refs/heads/wip/${NAME}`
const REMEDY = `run \`pnpm josh git:checkpoint ${NAME} "<what>"\` again`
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

async function subject_of(producer: string, revision: string): Promise<string> {
	return await in_tree(producer, ['log', '-1', '--format=%s', revision])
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

// A refused checkpoint names its cause and the re-run that follows the fix.
function expect_refused(cause: string): void {
	expect(console.error).toHaveBeenCalledWith(expect.stringContaining(cause))
	expect(console.error).toHaveBeenCalledWith(expect.stringContaining(REMEDY))
}

// The producer resolves the conflict on the shared file to its own side.
async function keep_own_side(producer: string): Promise<void> {
	await in_tree(producer, ['checkout', '--ours', SHARED_FILE])
	await in_tree(producer, ['add', SHARED_FILE])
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
		'merges the other producer in itself and carries both commits on wip/<name>',
		async () => {
			await checkpoint(PRODUCER_A, 'a.txt')
			const a_commit = await wip_tip()

			await expect(checkpoint(PRODUCER_B, 'b.txt')).resolves.toBe(0)
			const b_commit = await in_tree(PRODUCER_B, ['rev-parse', 'HEAD^1'])

			expect(await subject_of(PRODUCER_B, b_commit)).toBe('WIP checkpoint: edit b.txt')
			expect(await wip_tip()).toBe(await head_of(PRODUCER_B))
			expect(await contains(a_commit)).toBe(true)
		},
		TIMEOUT_MS,
	)

	it(
		'fast-forwards a clean worktree to wip/<name> without a commit of its own',
		async () => {
			await checkpoint(PRODUCER_A, 'a.txt')
			process.chdir(tree_of(PRODUCER_B))

			await expect(git_checkpoint.run([NAME, 'start'])).resolves.toBe(0)
			expect(await head_of(PRODUCER_B)).toBe(await head_of(PRODUCER_A))
			expect(await wip_tip()).toBe(await head_of(PRODUCER_A))
		},
		TIMEOUT_MS,
	)
})

// The ship's tip guard reads only the tip subject, so a take-in merge commit must still read as a checkpoint.
describe('git_checkpoint.run — the subject of a take-in merge', () => {
	it(
		'gives the merge a checkpoint subject naming the branch taken in',
		async () => {
			await checkpoint(PRODUCER_A, 'a.txt')
			await checkpoint(PRODUCER_B, 'b.txt')

			expect(await subject_of(PRODUCER_B, 'HEAD')).toBe(`WIP checkpoint: take in wip/${NAME}`)
		},
		TIMEOUT_MS,
	)
})

// Both producers edit one file; the checkpoint's own take-in conflicts and the producer keeps its side.
describe('git_checkpoint.run — a conflicted take-in of wip/<name>', () => {
	it(
		'stops on the conflict, keeps the ref, and concludes the merge once it is resolved',
		async () => {
			const a_commit = await checkpoint_text(PRODUCER_A, 'a')
			const b_commit = await checkpoint_text(PRODUCER_B, 'b')

			expect_refused(`merging wip/${NAME} in stopped on a conflict`)
			expect(await wip_tip()).toBe(a_commit)
			await keep_own_side(PRODUCER_B)

			await expect(git_checkpoint.run([NAME, 'conflict resolved'])).resolves.toBe(0)
			await expect(in_tree(PRODUCER_B, ['rev-parse', '--verify', 'MERGE_HEAD'])).rejects.toThrow()
			expect(await wip_tip()).toBe(await head_of(PRODUCER_B))
			expect(await contains(a_commit)).toBe(true)
			expect(await contains(b_commit)).toBe(true)
		},
		TIMEOUT_MS,
	)
})

// A conflicted take-in left as git wrote it: `git add -A` would stage the markers.
describe('git_checkpoint.run — unresolved conflict markers', () => {
	it(
		'refuses the commit, naming the file, and commits once the markers are gone',
		async () => {
			await checkpoint_text(PRODUCER_A, 'a')
			await checkpoint_text(PRODUCER_B, 'b')
			const before = await head_of(PRODUCER_B)

			await expect(git_checkpoint.run([NAME, 'markers left'])).resolves.toBe(1)
			expect(console.error).toHaveBeenCalledWith(
				expect.stringContaining(`conflict markers remain in ${SHARED_FILE}`),
			)
			expect(await head_of(PRODUCER_B)).toBe(before)

			await writeFile(path.join(tree_of(PRODUCER_B), SHARED_FILE), 'a\nb\n')
			await expect(git_checkpoint.run([NAME, 'markers removed'])).resolves.toBe(0)
			expect(await wip_tip()).toBe(await head_of(PRODUCER_B))
		},
		TIMEOUT_MS,
	)
})

// The pre-finish consolidation: producer B's own `wip/other` is merged into `wip/<name>`.
describe('git_checkpoint.run — --merge another wip branch', () => {
	it(
		'takes wip/<other> in and moves wip/<name> to the result',
		async () => {
			await checkpoint(PRODUCER_A, 'a.txt')
			process.chdir(tree_of(PRODUCER_B))
			await writeFile(path.join(tree_of(PRODUCER_B), 'b.txt'), 'b\n')
			await git_checkpoint.run([OTHER, 'edit b.txt'])
			const other_commit = await head_of(PRODUCER_B)

			process.chdir(tree_of(PRODUCER_A))
			await expect(git_checkpoint.run(CONSOLIDATE)).resolves.toBe(0)
			expect(await wip_tip()).toBe(await head_of(PRODUCER_A))
			expect(await contains(other_commit)).toBe(true)
		},
		TIMEOUT_MS,
	)

	it(
		'refuses a wip/<other> that does not exist and leaves wip/<name> where it was',
		async () => {
			await checkpoint(PRODUCER_A, 'a.txt')
			const tip = await wip_tip()

			await expect(git_checkpoint.run(CONSOLIDATE)).resolves.toBe(1)
			expect_refused(`wip/${OTHER} does not exist`)
			expect(await wip_tip()).toBe(tip)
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
			expect_refused(`wip/${NAME} moved while this checkpoint ran`)
			expect(await wip_tip()).toBe(racing)
		},
		TIMEOUT_MS,
	)
})
