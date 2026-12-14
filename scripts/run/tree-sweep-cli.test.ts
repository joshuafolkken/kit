import { existsSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { git_fixture_workspace, type FixtureWorkspace } from '#scripts/git/git-fixture-workspace'
import { git_spawn } from '#scripts/git/git-spawn'
import { git_worktree } from '#scripts/git/git-worktree'
import { COMMAND_MAP } from '#scripts/josh/josh-command-map'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tree_sweep_cli } from './tree-sweep-cli'

// Against a real repository: the sweep's safety is in what git does with the trees, so a mocked git
// would pin the arguments, not the outcome (joshuafolkken/kit#9367).
const { git, open_workspace, close_workspace, MAIN_BRANCH } = git_fixture_workspace
const SUCCESS = 0
const FAILURE = 1
const SLOW_MS = 60_000
// tree-sweep-cli.ts's READ_CONCURRENCY; the fixture's five live agent trees exceed it.
const READ_WIDTH = 4
const WORKTREE = 'worktree'
const ORPHAN_BRANCH = 'worktree-agent-orphan'
const AGENTS = ['merged', 'wip', 'dirty', 'orphan', 'locked', 'gone'] as const

type Agent = (typeof AGENTS)[number]

const fixture: FixtureWorkspace = {
	previous_cwd: '',
	restore_environment: undefined,
	workspace: '',
}

function root(): string {
	return realpathSync(fixture.workspace)
}

function tree(name: Agent): string {
	return path.join(root(), '.claude', 'worktrees', `agent-${name}`)
}

function outside_tree(): string {
	return path.join(root(), '.kit-lanes', 'lane')
}

async function add(name: Agent, extra: ReadonlyArray<string> = []): Promise<void> {
	await git(root(), [WORKTREE, 'add', ...extra, '-b', `worktree-agent-${name}`, tree(name)])
}

// The message names the tree: two empty commits on one parent within a second would share a hash.
async function commit(directory: string): Promise<void> {
	await git(directory, ['commit', '--allow-empty', '-m', path.basename(directory)])
}

// One tree per row of the issue's table, plus a lane outside `.claude/worktrees/agent-*`. Sequential:
// concurrent `worktree add` calls race on the repository's lock files.
async function add_trees(): Promise<void> {
	await add('merged')
	await add('wip')
	await add('dirty')
	await add('orphan')
	await add('locked', ['--lock', '--reason', 'claude agent'])
	await add('gone', ['--lock', '--reason', 'initializing'])
	await git(root(), [WORKTREE, 'add', '-b', 'lane', outside_tree()])
}

async function change_trees(): Promise<void> {
	await commit(tree('wip'))
	await git(root(), ['branch', 'wip/board', 'worktree-agent-wip'])
	await commit(tree('orphan'))
	writeFileSync(path.join(tree('dirty'), 'note.txt'), 'unsaved\n')
	rmSync(tree('gone'), { recursive: true, force: true })
}

// `git branch` lists in ref order already.
async function branches(): Promise<Array<string>> {
	const output = await git(root(), ['branch', '--format=%(refname:short)'])

	return output.split('\n')
}

async function registrations(): Promise<string> {
	return await git(root(), [WORKTREE, 'list', '--porcelain'])
}

// Calls through to git and records how many `git status` reads — one per tree — ran at once.
function count_status_peak(): { value: number } {
	const original = git_spawn.read.bind(git_spawn)
	const peak = { value: 0 }
	let in_flight = 0

	vi.spyOn(git_spawn, 'read').mockImplementation(async (...parameters) => {
		if (!parameters[0].includes('status')) return await original(...parameters)
		in_flight += 1
		peak.value = Math.max(peak.value, in_flight)

		try {
			return await original(...parameters)
		} finally {
			in_flight -= 1
		}
	})

	return peak
}

function are_listed(listed: string, names: ReadonlyArray<Agent>): ReadonlyArray<boolean> {
	return names.map((name) => listed.includes(`agent-${name}`))
}

beforeEach(async () => {
	Object.assign(fixture, open_workspace('kit-tree-sweep-'))
	await git(root(), ['init', MAIN_BRANCH])
	await commit(root())
	await add_trees()
	await change_trees()
	process.chdir(root())
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
}, SLOW_MS)

afterEach(async () => {
	vi.restoreAllMocks()
	await close_workspace(fixture)
})

describe('tree:sweep without --apply (ac-7549c95e)', () => {
	it(
		'lists the trees and removes, prunes and deletes nothing',
		async () => {
			const [before_trees, before_branches] = [await registrations(), await branches()]
			const present = AGENTS.filter((name) => name !== 'gone').map((name) => existsSync(tree(name)))

			expect(await tree_sweep_cli.run([])).toBe(SUCCESS)
			expect(await registrations()).toBe(before_trees)
			expect(await branches()).toEqual(before_branches)
			expect(present).not.toContain(false)
			expect(String(vi.mocked(console.info).mock.calls[0]?.[0])).toContain(
				'remove: 2 · prune: 1 · keep: 3 · outside: 2 · dry run',
			)
		},
		SLOW_MS,
	)

	// Hundreds of trees read at once outlast git_spawn's timeout: the reads go through a bounded pool.
	it(
		'reads no more than the pool width of trees at once',
		async () => {
			const peak = count_status_peak()

			expect(await tree_sweep_cli.run([])).toBe(SUCCESS)
			expect(peak.value).toBeGreaterThan(0)
			expect(peak.value).toBeLessThanOrEqual(READ_WIDTH)
		},
		SLOW_MS,
	)

	it('refuses any other argument', async () => {
		expect(await tree_sweep_cli.run(['--force'])).toBe(FAILURE)
		expect(await registrations()).not.toBe('')
	})
})

describe('tree:sweep reading a tree removed by another process', () => {
	it(
		'lists a registered tree whose directory is gone as prune without rejecting',
		async () => {
			await expect(tree_sweep_cli.run([])).resolves.toBe(SUCCESS)

			const rows = String(vi.mocked(console.info).mock.calls[0]?.[0]).split('\n')
			const row = rows.find((line) => line.includes('agent-gone')) ?? ''

			expect(row).toContain('prune')
		},
		SLOW_MS,
	)
})

describe('tree:sweep --apply removes and prunes', () => {
	it(
		'removes the trees kept in main or on wip/, prunes the gone one, keeps the rest',
		async () => {
			expect(await tree_sweep_cli.run(['--apply'])).toBe(SUCCESS)

			const listed = await registrations()

			expect(are_listed(listed, ['merged', 'wip', 'gone'])).not.toContain(true)
			expect(are_listed(listed, ['dirty', 'orphan', 'locked'])).not.toContain(false)
			expect(existsSync(outside_tree())).toBe(true)
		},
		SLOW_MS,
	)

	// Run from inside a removable tree, the sweep keeps that tree and the rest still apply.
	it(
		'keeps the tree it runs in and removes the others',
		async () => {
			process.chdir(tree('merged'))

			expect(await tree_sweep_cli.run(['--apply'])).toBe(SUCCESS)

			const listed = await registrations()

			expect(existsSync(tree('merged'))).toBe(true)
			expect(are_listed(listed, ['merged'])).toStrictEqual([true])
			expect(are_listed(listed, ['wip', 'gone'])).not.toContain(true)
		},
		SLOW_MS,
	)

	// ac-274daf5a: uncommitted work survives the flag.
	it(
		'keeps the tree with uncommitted changes and its file',
		async () => {
			await tree_sweep_cli.run(['--apply'])
			const note = path.join(tree('dirty'), 'note.txt')

			expect(existsSync(note)).toBe(true)
		},
		SLOW_MS,
	)
})

const LATER_TREE = 'agent-later'
const MAIN = 'main'
// Clean, unlocked trees outside the merge: on main before it, on main after it, on another `wip/`.
const KEPT_BY_SCOPE = ['agent-merged', LATER_TREE, 'agent-orphan']

// `wip/board` lands in main (`merge_flag` picks a merge commit or a fast-forward) and main moves on;
// then a clean, unlocked tree on main's new tip, and the orphan tree kept on another `wip/` branch.
async function land_board_and_move_on(merge_flag: string): Promise<string> {
	const later = path.join(path.dirname(tree('wip')), LATER_TREE)

	await git(root(), ['merge', merge_flag, '-m', 'land wip/board', 'wip/board'])
	await commit(root())
	await git(root(), [WORKTREE, 'add', '-b', 'worktree-agent-later', later])
	await git(root(), ['branch', 'wip/other', ORPHAN_BRANCH])

	return await git(root(), ['rev-parse', 'wip/board'])
}

function dry_run_row(name: string): string {
	const rows = String(vi.mocked(console.info).mock.calls.at(-1)?.[0]).split('\n')

	return rows.find((line) => line.includes(name)) ?? ''
}

describe('tree_sweep_cli.apply_merged — only the trees one merge brought in', () => {
	it(
		'removes the merged wip tree and keeps old-main, later-main and other-wip trees',
		async () => {
			const tip = await land_board_and_move_on('--no-ff')

			expect(await tree_sweep_cli.apply_merged(tip, MAIN)).toBe(SUCCESS)

			const listed = await registrations()

			expect(are_listed(listed, ['wip'])).toStrictEqual([false])
			expect(are_listed(listed, ['merged', 'orphan', 'dirty', 'locked'])).not.toContain(false)
			expect(listed).toContain(LATER_TREE)
			// The repository-wide sweep would have removed each tree kept above.
			expect(await tree_sweep_cli.run([])).toBe(SUCCESS)
			expect(KEPT_BY_SCOPE.map((name) => dry_run_row(name).split(' ', 1)[0])).toStrictEqual(
				KEPT_BY_SCOPE.map(() => 'remove'),
			)
		},
		SLOW_MS,
	)
})

describe('tree_sweep_cli.apply_merged — a tip no merge brought in', () => {
	// A tip on main's first-parent chain is main's own history, not a merge's second parent.
	it(
		'removes no tree when main took the tip in by fast-forward',
		async () => {
			const tip = await land_board_and_move_on('--ff-only')
			const before = await registrations()

			expect(await tree_sweep_cli.apply_merged(tip, MAIN)).toBe(SUCCESS)
			expect(await registrations()).toBe(before)
		},
		SLOW_MS,
	)

	it(
		'removes no tree for a tip main does not hold',
		async () => {
			const tip = await git(root(), ['rev-parse', 'wip/board'])
			const before = await registrations()

			expect(await tree_sweep_cli.apply_merged(tip, MAIN)).toBe(SUCCESS)
			expect(await registrations()).toBe(before)
		},
		SLOW_MS,
	)
})

describe('tree:sweep --apply branches', () => {
	it(
		'deletes the removed trees’ worktree-agent-* branches and leaves the wip/ branch',
		async () => {
			await tree_sweep_cli.run(['--apply'])

			expect(await branches()).toEqual([
				'lane',
				'main',
				'wip/board',
				'worktree-agent-dirty',
				'worktree-agent-gone',
				'worktree-agent-locked',
				ORPHAN_BRANCH,
			])
		},
		SLOW_MS,
	)

	it(
		'keeps a worktree-agent-* branch that moved after the read',
		async () => {
			const reference = `refs/heads/${ORPHAN_BRANCH}`
			const read_head = await git(root(), ['rev-parse', reference])

			await commit(tree('orphan'))

			await expect(git_worktree.reference_delete_at(reference, read_head)).rejects.toThrow()
			expect(await branches()).toContain(ORPHAN_BRANCH)
		},
		SLOW_MS,
	)
})

describe('josh tree:sweep registration', () => {
	it('is registered as a josh command', () => {
		expect(COMMAND_MAP['tree:sweep']?.script).toBe('scripts/run/tree-sweep-cli.ts')
	})
})
