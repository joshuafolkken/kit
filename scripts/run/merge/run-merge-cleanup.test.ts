import { beforeEach, describe, expect, it, vi } from 'vitest'

// The post-merge cleanup: the producer trees of the Issue's merged `wip/` branch, then that branch,
// local and on origin, once its tip is in the default branch — and never a failed merge.

const mocks = vi.hoisted(() => ({
	read_issue: vi.fn<() => Promise<unknown>>(),
	sweep_run: vi.fn<(tip: string, target: string) => Promise<number>>(),
	read: vi.fn<(arguments_: Array<string>) => Promise<string>>(),
	read_remote: vi.fn<(arguments_: Array<string>) => Promise<string>>(),
	is_ancestor: vi.fn<(sha: string, of: string) => Promise<boolean>>(),
	worktree_list: vi.fn<() => Promise<string>>(),
	ls_remote_branch: vi.fn<() => Promise<string>>(),
	reference_delete_at: vi.fn<() => Promise<string>>(),
	fetch_branch: vi.fn<(branch: string) => Promise<string>>(),
}))

vi.mock('#scripts/issue/issue-body-adopt-branch', () => ({
	issue_body_adopt_branch: { read_issue: mocks.read_issue },
}))
vi.mock('#scripts/run/tree-sweep-repo', () => ({
	tree_sweep_repo: { apply_merged: mocks.sweep_run },
}))
vi.mock('#scripts/git/git-spawn', () => ({
	git_spawn: { read: mocks.read, read_remote: mocks.read_remote },
}))
vi.mock('#scripts/git/git-ancestor', () => ({
	git_ancestor: { is_ancestor: mocks.is_ancestor },
}))
vi.mock('#scripts/git/git-command', () => ({
	git_command: { get_default_branch: vi.fn(async () => 'main'), fetch_branch: mocks.fetch_branch },
}))
vi.mock('#scripts/git/git-worktree', () => ({
	git_worktree: {
		worktree_list: mocks.worktree_list,
		ls_remote_branch: mocks.ls_remote_branch,
		reference_delete_at: mocks.reference_delete_at,
	},
}))

const { run_merge_cleanup } = await import('./run-merge-cleanup')
const { session_cite } = await import('#scripts/issue/session-cite')

const CHILD = '9720'
const SKIPPED = `${session_cite.issue(CHILD)}: post-merge cleanup skipped —`
const BRANCH = 'wip/post-merge-cleanup'
const REFERENCE = `refs/heads/${BRANCH}`
const LOCAL_TIP = 'a'.repeat(40)
const REMOTE_TIP = 'b'.repeat(40)
const ORIGIN_MAIN = 'refs/remotes/origin/main'
const ROW = { kind: 'row', row: { branch: BRANCH, sha: LOCAL_TIP } }
const OTHER_TREE = 'worktree /repo\nHEAD c\nbranch refs/heads/main\n'
const HOLDING_TREE = `worktree /repo/.claude/worktrees/x\nHEAD ${LOCAL_TIP}\nbranch ${REFERENCE}\n`
const SWEEP_NOTE = 'tree:sweep — remove: 1'
const REMOTE_DELETE = [
	'push',
	'--no-verify',
	`--force-with-lease=${REFERENCE}:${REMOTE_TIP}`,
	'origin',
	`:${REFERENCE}`,
]

beforeEach(() => {
	mocks.read_issue.mockReset().mockResolvedValue(ROW)
	mocks.sweep_run.mockReset().mockResolvedValue(0)
	mocks.read.mockReset().mockResolvedValue(LOCAL_TIP)
	mocks.read_remote.mockReset().mockResolvedValue('')
	mocks.is_ancestor.mockReset().mockResolvedValue(true)
	mocks.worktree_list.mockReset().mockResolvedValue(OTHER_TREE)
	mocks.ls_remote_branch.mockReset().mockResolvedValue(`${REMOTE_TIP}\t${REFERENCE}`)
	mocks.reference_delete_at.mockReset().mockResolvedValue('')
	mocks.fetch_branch.mockReset().mockResolvedValue('')
	vi.spyOn(console, 'error').mockReturnValue()
})

describe('run_merge_cleanup.clean — what a merged no-filing branch leaves behind', () => {
	it('sweeps the merged tip’s producer trees, then deletes the wip branch here and on origin', async () => {
		await run_merge_cleanup.clean(CHILD)

		expect(mocks.sweep_run).toHaveBeenCalledWith(LOCAL_TIP, ORIGIN_MAIN)
		expect(mocks.is_ancestor).toHaveBeenCalledWith(LOCAL_TIP, ORIGIN_MAIN)
		expect(mocks.reference_delete_at).toHaveBeenCalledWith(REFERENCE, LOCAL_TIP)
		expect(mocks.read_remote).toHaveBeenCalledWith(REMOTE_DELETE)
	})

	it('removes no tree and deletes no branch when the Issue has no adopt-branch row', async () => {
		mocks.read_issue.mockResolvedValue({ kind: 'none' })

		await run_merge_cleanup.clean(CHILD)

		expect(mocks.sweep_run).not.toHaveBeenCalled()
		expect(mocks.reference_delete_at).not.toHaveBeenCalled()
		expect(mocks.read_remote).not.toHaveBeenCalled()
	})

	it('keeps the trees and the branch when the default branch does not contain its tip', async () => {
		mocks.is_ancestor.mockResolvedValue(false)

		await run_merge_cleanup.clean(CHILD)

		expect(mocks.sweep_run).not.toHaveBeenCalled()
		expect(mocks.reference_delete_at).not.toHaveBeenCalled()
		expect(mocks.read_remote).not.toHaveBeenCalled()
	})
})

describe('run_merge_cleanup.clean — a skip is never silent', () => {
	it('says on stderr that it skipped when the fetched default branch lacks the local tip', async () => {
		mocks.is_ancestor.mockResolvedValue(false)

		await run_merge_cleanup.clean(CHILD)

		expect(console.error).toHaveBeenCalledExactlyOnceWith(
			`${SKIPPED} the tip ${LOCAL_TIP} of ${REFERENCE} is not in ${ORIGIN_MAIN}`,
		)
	})

	it('stays silent when the Issue has no adopt-branch row', async () => {
		mocks.read_issue.mockResolvedValue({ kind: 'none' })

		await run_merge_cleanup.clean(CHILD)

		expect(console.error).not.toHaveBeenCalled()
		expect(mocks.fetch_branch).not.toHaveBeenCalled()
	})

	// No local branch is nothing to skip: only the origin branch is left to delete.
	it('stays silent and touches no tree when the local branch is already gone', async () => {
		mocks.read.mockRejectedValue(new Error('rev-parse exited 1'))

		await run_merge_cleanup.clean(CHILD)

		expect(mocks.fetch_branch).toHaveBeenCalledWith('main')
		expect(console.error).not.toHaveBeenCalled()
		expect(mocks.sweep_run).not.toHaveBeenCalled()
		expect(mocks.reference_delete_at).not.toHaveBeenCalled()
		expect(mocks.read_remote).toHaveBeenCalledWith(REMOTE_DELETE)
	})
})

describe('run_merge_cleanup.clean — what it leaves in place', () => {
	it('keeps a local branch a work tree still has checked out', async () => {
		mocks.worktree_list.mockResolvedValue(`${OTHER_TREE}\n${HOLDING_TREE}`)

		await run_merge_cleanup.clean(CHILD)

		expect(mocks.reference_delete_at).not.toHaveBeenCalled()
		expect(mocks.read_remote).toHaveBeenCalledWith(REMOTE_DELETE)
	})

	it('pushes no delete when origin has no such branch', async () => {
		mocks.ls_remote_branch.mockResolvedValue('')

		await run_merge_cleanup.clean(CHILD)

		expect(mocks.reference_delete_at).toHaveBeenCalledOnce()
		expect(mocks.read_remote).not.toHaveBeenCalled()
	})
})

describe('run_merge_cleanup.clean — order', () => {
	// A producer tree is the one place the wip branch may still be checked out.
	it('removes the trees before it deletes the branch', async () => {
		await run_merge_cleanup.clean(CHILD)

		const [sweep_order = 0] = mocks.sweep_run.mock.invocationCallOrder
		const [local_order = 0] = mocks.reference_delete_at.mock.invocationCallOrder
		const [remote_order = 0] = mocks.read_remote.mock.invocationCallOrder

		expect(sweep_order).toBeGreaterThan(0)
		expect(sweep_order).toBeLessThan(local_order)
		expect(sweep_order).toBeLessThan(remote_order)
	})

	// The merge just landed on origin; a held or failed `main:sync` leaves `origin/main` behind it.
	it('fetches the default branch before it checks the tip against it', async () => {
		await run_merge_cleanup.clean(CHILD)

		const [fetch_order = 0] = mocks.fetch_branch.mock.invocationCallOrder
		const [ancestor_order = 0] = mocks.is_ancestor.mock.invocationCallOrder

		expect(mocks.fetch_branch).toHaveBeenCalledWith('main')
		expect(fetch_order).toBeGreaterThan(0)
		expect(fetch_order).toBeLessThan(ancestor_order)
	})

	it('sweeps and deletes once the fetch brings in the merge a stale default branch lacked', async () => {
		let fetched = false

		mocks.fetch_branch.mockImplementation(async () => {
			fetched = true

			return ''
		})
		mocks.is_ancestor.mockImplementation(async () => fetched)

		await run_merge_cleanup.clean(CHILD)

		expect(mocks.sweep_run).toHaveBeenCalledWith(LOCAL_TIP, ORIGIN_MAIN)
		expect(mocks.reference_delete_at).toHaveBeenCalledWith(REFERENCE, LOCAL_TIP)
		expect(mocks.read_remote).toHaveBeenCalledWith(REMOTE_DELETE)
	})
})

describe('run_merge_cleanup.clean — the merge it runs beside', () => {
	it('logs one line and resolves when a step fails, so the merge still counts', async () => {
		mocks.sweep_run.mockRejectedValue(new Error('git exploded'))

		await expect(run_merge_cleanup.clean(CHILD)).resolves.toBeUndefined()
		expect(console.error).toHaveBeenCalledOnce()
		expect(mocks.reference_delete_at).not.toHaveBeenCalled()
	})

	it('logs the skipped line and resolves when the fetch fails, touching nothing', async () => {
		mocks.fetch_branch.mockRejectedValue(new Error('could not read from remote'))

		await expect(run_merge_cleanup.clean(CHILD)).resolves.toBeUndefined()
		expect(console.error).toHaveBeenCalledExactlyOnceWith(`${SKIPPED} could not read from remote`)
		expect(mocks.is_ancestor).not.toHaveBeenCalled()
		expect(mocks.sweep_run).not.toHaveBeenCalled()
		expect(mocks.reference_delete_at).not.toHaveBeenCalled()
		expect(mocks.read_remote).not.toHaveBeenCalled()
	})

	it("keeps the sweep's report off stdout, which carries only the verdict", async () => {
		const info = vi.spyOn(console, 'info').mockReturnValue()

		mocks.sweep_run.mockImplementation(async () => {
			console.info(SWEEP_NOTE)

			return 0
		})

		await run_merge_cleanup.clean(CHILD)

		expect(info).not.toHaveBeenCalled()
		expect(console.error).toHaveBeenCalledWith(SWEEP_NOTE)
	})
})
