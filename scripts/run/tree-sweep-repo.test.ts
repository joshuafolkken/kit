import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tree_sweep_repo } from './tree-sweep-repo'
import { tree_sweep_repo_fixture } from './tree-sweep-repo-fixture'

const { ORPHAN_BRANCH, SLOW_MS, WORKTREE, are_listed, commit, git, registrations, root, tree } =
	tree_sweep_repo_fixture
const SUCCESS = 0
const LATER_TREE = 'agent-later'
const MAIN = 'main'
// Clean, unlocked trees outside the merge: on main before it, on main after it, on another `wip/`.
const KEPT_BY_SCOPE = ['agent-merged', LATER_TREE, 'agent-orphan']

beforeEach(async () => {
	await tree_sweep_repo_fixture.open()
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
}, SLOW_MS)

afterEach(async () => {
	vi.restoreAllMocks()
	await tree_sweep_repo_fixture.close()
})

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

describe('tree_sweep_repo.apply_merged — only the trees one merge brought in', () => {
	it(
		'removes the merged wip tree and keeps old-main, later-main and other-wip trees',
		async () => {
			const tip = await land_board_and_move_on('--no-ff')

			expect(await tree_sweep_repo.apply_merged(tip, MAIN)).toBe(SUCCESS)

			const listed = await registrations()

			expect(are_listed(listed, ['wip'])).toStrictEqual([false])
			expect(are_listed(listed, ['merged', 'orphan', 'dirty', 'locked'])).not.toContain(false)
			expect(listed).toContain(LATER_TREE)
			// The repository-wide sweep would have removed each tree kept above.
			expect(await tree_sweep_repo.sweep(false)).toBe(SUCCESS)
			expect(KEPT_BY_SCOPE.map((name) => dry_run_row(name).split(' ', 1)[0])).toStrictEqual(
				KEPT_BY_SCOPE.map(() => 'remove'),
			)
		},
		SLOW_MS,
	)
})

describe('tree_sweep_repo.apply_merged — a tip no merge brought in', () => {
	// A tip on main's first-parent chain is main's own history, not a merge's second parent.
	it(
		'removes no tree when main took the tip in by fast-forward',
		async () => {
			const tip = await land_board_and_move_on('--ff-only')
			const before = await registrations()

			expect(await tree_sweep_repo.apply_merged(tip, MAIN)).toBe(SUCCESS)
			expect(await registrations()).toBe(before)
		},
		SLOW_MS,
	)

	it(
		'removes no tree for a tip main does not hold',
		async () => {
			const tip = await git(root(), ['rev-parse', 'wip/board'])
			const before = await registrations()

			expect(await tree_sweep_repo.apply_merged(tip, MAIN)).toBe(SUCCESS)
			expect(await registrations()).toBe(before)
		},
		SLOW_MS,
	)
})
