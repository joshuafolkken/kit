import { existsSync } from 'node:fs'
import path from 'node:path'
import { git_spawn } from '#scripts/git/git-spawn'
import { git_worktree } from '#scripts/git/git-worktree'
import { COMMAND_MAP } from '#scripts/josh/josh-command-map'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tree_sweep_cli } from './tree-sweep-cli'
import { tree_sweep_repo_fixture } from './tree-sweep-repo-fixture'

const {
	AGENTS,
	ORPHAN_BRANCH,
	SLOW_MS,
	are_listed,
	branches,
	commit,
	git,
	outside_tree,
	registrations,
	root,
	tree,
} = tree_sweep_repo_fixture
const SUCCESS = 0
const FAILURE = 1
// tree-sweep-repo.ts's READ_CONCURRENCY; the fixture's five live agent trees exceed it.
const READ_WIDTH = 4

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

beforeEach(async () => {
	await tree_sweep_repo_fixture.open()
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
}, SLOW_MS)

afterEach(async () => {
	vi.restoreAllMocks()
	await tree_sweep_repo_fixture.close()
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
