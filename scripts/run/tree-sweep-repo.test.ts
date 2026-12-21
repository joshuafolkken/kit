import { existsSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { git_directory } from '#scripts/discovery/git-directory'
import { git_fixture_workspace, type FixtureWorkspace } from '#scripts/git/git-fixture-workspace'
import { git_spawn } from '#scripts/git/git-spawn'
import { git_worktree } from '#scripts/git/git-worktree'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tree_sweep_repo } from './tree-sweep-repo'

// Against a real repository: the sweep's safety is in what git does with the trees, so a mocked git
// would pin the arguments, not the outcome (joshuafolkken/kit#9367).
const { git, open_workspace, close_workspace, MAIN_BRANCH } = git_fixture_workspace
const SUCCESS = 0
const SLOW_MS = 60_000
// tree-sweep-repo.ts's READ_CONCURRENCY; the fixture's five live agent trees exceed it.
const READ_WIDTH = 4
const WORKTREE = 'worktree'
const ORPHAN_BRANCH = 'worktree-agent-orphan'
const AGENTS = ['merged', 'wip', 'dirty', 'orphan', 'locked', 'gone'] as const
const LATER_TREE = 'agent-later'
const MAIN = 'main'
// The clean, unlocked tree outside the merge and outside main: kept on another `wip/` branch.
const OTHER_WIP_TREE = 'agent-orphan'
// Past tree-sweep-repo.ts's one-day bound for a tree no longer in use.
const TWO_DAYS_MS = 172_800_000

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

function set_mtime(file: string, age_ms: number): void {
	const time = new Date(Date.now() - age_ms)

	utimesSync(file, time, time)
}

// Dates a tree's own gitdir `index`, the sweep's last-git-write signal, `age_ms` back.
function set_last_used(directory: string, age_ms: number): void {
	set_mtime(path.join(git_directory.own_git_directory(directory) ?? '', 'index'), age_ms)
}

// Every live fixture tree was last used two days ago, past the sweep's one-day bound for a live
// producer.
function age_trees(): void {
	for (const name of AGENTS) {
		if (name !== 'gone') set_last_used(tree(name), TWO_DAYS_MS)
	}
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
	age_trees()
	process.chdir(root())
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
}, SLOW_MS)

afterEach(async () => {
	vi.restoreAllMocks()
	await close_workspace(fixture)
})

describe('tree_sweep_repo.sweep without applying (ac-7549c95e)', () => {
	it(
		'lists the trees and removes, prunes and deletes nothing',
		async () => {
			const [before_trees, before_branches] = [await registrations(), await branches()]
			const present = AGENTS.filter((name) => name !== 'gone').map((name) => existsSync(tree(name)))

			expect(await tree_sweep_repo.sweep(false)).toBe(SUCCESS)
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

			expect(await tree_sweep_repo.sweep(false)).toBe(SUCCESS)
			expect(peak.value).toBeGreaterThan(0)
			expect(peak.value).toBeLessThanOrEqual(READ_WIDTH)
		},
		SLOW_MS,
	)
})

describe('tree_sweep_repo.sweep reading a tree removed by another process', () => {
	it(
		'lists a registered tree whose directory is gone as prune without rejecting',
		async () => {
			await expect(tree_sweep_repo.sweep(false)).resolves.toBe(SUCCESS)

			const rows = String(vi.mocked(console.info).mock.calls[0]?.[0]).split('\n')
			const row = rows.find((line) => line.includes('agent-gone')) ?? ''

			expect(row).toContain('prune')
		},
		SLOW_MS,
	)
})

describe('tree_sweep_repo.sweep applied removes and prunes', () => {
	it(
		'removes the trees kept in main or on wip/, prunes the gone one, keeps the rest',
		async () => {
			expect(await tree_sweep_repo.sweep(true)).toBe(SUCCESS)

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

			expect(await tree_sweep_repo.sweep(true)).toBe(SUCCESS)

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
			await tree_sweep_repo.sweep(true)
			const note = path.join(tree('dirty'), 'note.txt')

			expect(existsSync(note)).toBe(true)
		},
		SLOW_MS,
	)
})

describe('tree_sweep_repo.sweep applied — branches', () => {
	it(
		'deletes the removed trees’ worktree-agent-* branches and leaves the wip/ branch',
		async () => {
			await tree_sweep_repo.sweep(true)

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

function later_tree(): string {
	return path.join(path.dirname(tree('wip')), LATER_TREE)
}

// `wip/board` lands in main (`merge_flag` picks a merge commit or a fast-forward) and main moves on;
// then a clean, unlocked tree on main's new tip, and the orphan tree kept on another `wip/` branch.
async function land_board_and_move_on(merge_flag: string): Promise<string> {
	await git(root(), ['merge', merge_flag, '-m', 'land wip/board', 'wip/board'])
	await commit(root())
	await git(root(), [WORKTREE, 'add', '-b', 'worktree-agent-later', later_tree()])
	await git(root(), ['branch', 'wip/other', ORPHAN_BRANCH])

	return await git(root(), ['rev-parse', 'wip/board'])
}

function dry_run_row(name: string): string {
	const rows = String(vi.mocked(console.info).mock.calls.at(-1)?.[0]).split('\n')

	return rows.find((line) => line.includes(name)) ?? ''
}

// A tree parked on an older main commit (`agent-merged`) never advances, so no merge brings its HEAD
// in: the post-merge sweep takes every tree main holds as well, once older than a day (item 58). The
// fixture's trees are two days old; `agent-later` is created fresh on main's tip after the merge.
describe('tree_sweep_repo.apply_merged — the merged trees and the old trees main holds', () => {
	// Round-1 regression: another lane's producer, started clean on main's tip, outlives this merge.
	it(
		'removes the merged wip tree and the old tree in main, keeps the fresh tree on main’s tip',
		async () => {
			const tip = await land_board_and_move_on('--no-ff')

			expect(await tree_sweep_repo.apply_merged(tip, MAIN)).toBe(SUCCESS)

			const listed = await registrations()

			expect(are_listed(listed, ['wip', 'merged'])).not.toContain(true)
			expect(are_listed(listed, ['orphan', 'dirty', 'locked'])).not.toContain(false)
			expect(listed).toContain(LATER_TREE)
			// The repository-wide sweep would have removed the old tree kept on another wip/ branch.
			expect(await tree_sweep_repo.sweep(false)).toBe(SUCCESS)
			expect(dry_run_row(OTHER_WIP_TREE).split(' ', 1)[0]).toBe('remove')
		},
		SLOW_MS,
	)

	it(
		'removes an old tree on main’s tip too',
		async () => {
			const tip = await land_board_and_move_on('--no-ff')

			set_last_used(later_tree(), TWO_DAYS_MS)

			expect(await tree_sweep_repo.apply_merged(tip, MAIN)).toBe(SUCCESS)
			expect(await registrations()).not.toContain(LATER_TREE)
		},
		SLOW_MS,
	)
})

describe('tree_sweep_repo.apply_merged — fresh trees', () => {
	it(
		'keeps a fresh tree behind main and removes the merged branch’s own tree however fresh',
		async () => {
			const tip = await land_board_and_move_on('--no-ff')

			set_last_used(tree('merged'), 0)
			set_last_used(tree('wip'), 0)

			expect(await tree_sweep_repo.apply_merged(tip, MAIN)).toBe(SUCCESS)
			expect(are_listed(await registrations(), ['merged', 'wip'])).toStrictEqual([true, false])
		},
		SLOW_MS,
	)
})

describe('tree_sweep_repo.apply_merged — a tip no merge brought in', () => {
	it(
		'removes the old trees main holds when main took the tip in by fast-forward',
		async () => {
			const tip = await land_board_and_move_on('--ff-only')

			expect(await tree_sweep_repo.apply_merged(tip, MAIN)).toBe(SUCCESS)

			const listed = await registrations()

			expect(are_listed(listed, ['wip', 'merged'])).not.toContain(true)
			expect(are_listed(listed, ['orphan', 'dirty', 'locked'])).not.toContain(false)
			expect(listed).toContain(LATER_TREE)
		},
		SLOW_MS,
	)

	it(
		'keeps the unmerged wip tree for a tip main does not hold and removes the old tree in main',
		async () => {
			const tip = await git(root(), ['rev-parse', 'wip/board'])

			expect(await tree_sweep_repo.apply_merged(tip, MAIN)).toBe(SUCCESS)

			const listed = await registrations()

			expect(are_listed(listed, ['merged'])).toStrictEqual([false])
			expect(are_listed(listed, ['wip', 'orphan', 'dirty', 'locked'])).not.toContain(false)
		},
		SLOW_MS,
	)
})

describe('tree_sweep_repo.sweep applied — a tree used within the last day', () => {
	it(
		'keeps the fresh trees in main and on wip/ and removes the old ones',
		async () => {
			set_last_used(tree('merged'), 0)
			set_last_used(tree('wip'), 0)

			expect(await tree_sweep_repo.sweep(true)).toBe(SUCCESS)
			expect(are_listed(await registrations(), ['merged', 'wip'])).toStrictEqual([true, true])
			expect(dry_run_row('agent-merged')).toContain('used within the last day')
		},
		SLOW_MS,
	)
})

// A live session reusing a tree made days ago keeps writing its index; the `.git` file dates creation.
describe('tree_sweep_repo.sweep applied — dated by the index, not the .git file', () => {
	it(
		'keeps a tree created two days ago whose index was written just now',
		async () => {
			set_mtime(path.join(tree('merged'), '.git'), TWO_DAYS_MS)
			set_last_used(tree('merged'), 0)

			expect(await tree_sweep_repo.sweep(true)).toBe(SUCCESS)
			expect(are_listed(await registrations(), ['merged'])).toStrictEqual([true])
		},
		SLOW_MS,
	)

	it(
		'removes a tree with a fresh .git file whose index is two days old',
		async () => {
			set_mtime(path.join(tree('merged'), '.git'), 0)

			expect(await tree_sweep_repo.sweep(true)).toBe(SUCCESS)
			expect(are_listed(await registrations(), ['merged'])).toStrictEqual([false])
		},
		SLOW_MS,
	)

	// A `.git` file the sweep cannot stat counts as recent; git cannot read the tree either.
	it(
		'keeps a tree whose .git file cannot be read',
		async () => {
			const dot_git = path.join(tree('merged'), '.git')

			rmSync(dot_git)
			symlinkSync(path.join(root(), 'missing'), dot_git)

			expect(await tree_sweep_repo.sweep(true)).toBe(SUCCESS)
			expect(are_listed(await registrations(), ['merged'])).toStrictEqual([true])
		},
		SLOW_MS,
	)
})

// A branch whose work tree went away by another route is no registration, so only the branch pass
// sees it (joshuafolkken/kit#10022).
const TREELESS_MERGED = 'worktree-agent-treeless'
const TREELESS_AHEAD = 'worktree-agent-ahead'
const LOCAL_BRANCH = 'local-notes'
const FRESH_BRANCH = 'worktree-agent-fresh'

describe('tree_sweep_repo.sweep applied — branches with no work tree', () => {
	beforeEach(async () => {
		await git(root(), ['branch', TREELESS_MERGED, MAIN])
		await git(root(), ['branch', TREELESS_AHEAD, ORPHAN_BRANCH])
		await git(root(), ['branch', LOCAL_BRANCH, MAIN])
		await commit(root())
	})

	it(
		'removes a merged worktree-agent branch that no work tree holds',
		async () => {
			expect(await tree_sweep_repo.sweep(true)).toBe(SUCCESS)
			expect(await branches()).not.toContain(TREELESS_MERGED)
		},
		SLOW_MS,
	)

	it(
		'keeps an unmerged worktree-agent branch and a local branch that is not a worktree-agent one',
		async () => {
			expect(await tree_sweep_repo.sweep(true)).toBe(SUCCESS)
			expect(await branches()).toStrictEqual(expect.arrayContaining([TREELESS_AHEAD, LOCAL_BRANCH]))
		},
		SLOW_MS,
	)

	// `git worktree add -b` writes the branch before its work tree, so a branch level with main may be new.
	it(
		'keeps a worktree-agent branch level with main’s tip',
		async () => {
			await git(root(), ['branch', FRESH_BRANCH, MAIN])

			expect(await tree_sweep_repo.sweep(true)).toBe(SUCCESS)
			expect(await branches()).toContain(FRESH_BRANCH)
		},
		SLOW_MS,
	)
})

describe('tree_sweep_repo.sweep without applying — branches with no work tree', () => {
	it(
		'keeps the branches on a dry run',
		async () => {
			await git(root(), ['branch', TREELESS_MERGED, MAIN])
			await commit(root())

			expect(await tree_sweep_repo.sweep(false)).toBe(SUCCESS)
			expect(await branches()).toContain(TREELESS_MERGED)
		},
		SLOW_MS,
	)
})
