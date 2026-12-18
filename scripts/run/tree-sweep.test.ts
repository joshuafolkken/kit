import { describe, expect, it } from 'vitest'
import { tree_sweep, type Registration, type TreeFacts } from './tree-sweep'

const ROOT = '/repo/.claude/worktrees'
const AGENT = `${ROOT}/agent-a1`
const HEAD = 'a'.repeat(40)
const AGENT_BRANCH = 'refs/heads/worktree-agent-a1'
const MAIN_BRANCH = 'refs/heads/main'
const DIRTY = 'uncommitted changes'

function facts(overrides: Partial<TreeFacts> = {}, lock?: string): TreeFacts {
	return {
		registration: { path: AGENT, head: HEAD, branch: AGENT_BRANCH, lock },
		is_agent: true,
		is_current: false,
		exists: true,
		is_dirty: false,
		is_in_main: false,
		is_recent: false,
		wip_branches: [],
		...overrides,
	}
}

// A producer started on main's tip is clean, unlocked and in main at once: its age keeps it (item 58).
describe('tree_sweep.classify — a tree created within the last day', () => {
	const RECENT = { action: 'keep', reason: 'created within the last day' }

	it('keeps it when its HEAD is in the default branch, with the reason', () => {
		expect(tree_sweep.classify(facts({ is_recent: true, is_in_main: true }))).toEqual(RECENT)
	})

	it('keeps it when its HEAD is on a wip/ branch', () => {
		expect(tree_sweep.classify(facts({ is_recent: true, wip_branches: ['wip/x'] }))).toEqual(RECENT)
	})

	it('still prunes it when its directory is gone', () => {
		expect(tree_sweep.classify(facts({ is_recent: true, exists: false })).action).toBe('prune')
	})

	it('removes an older one in the default branch as before', () => {
		expect(tree_sweep.classify(facts({ is_in_main: true })).action).toBe('remove')
	})
})

// The six states of the hand-sorted 60 trees (joshuafolkken/kit#9367), in the order of its table.
describe('tree_sweep.classify — the six states (ac-ba1f5478)', () => {
	it.each([
		['HEAD in the default branch, clean', facts({ is_in_main: true }), 'remove'],
		['HEAD kept on a wip/ branch', facts({ wip_branches: ['wip/board'] }), 'remove'],
		[DIRTY, facts({ is_dirty: true, is_in_main: true }), 'keep'],
		['a commit kept nowhere else', facts(), 'keep'],
		['gone, locked initializing', facts({ exists: false }, 'initializing'), 'prune'],
		['in use: locked by a running agent', facts({ is_in_main: true }, 'claude agent a1'), 'keep'],
	])('%s → %s', (_name, input, action) => {
		expect(tree_sweep.classify(input).action).toBe(action)
	})

	it('keeps an uncommitted tree whose HEAD is also on a wip/ branch', () => {
		const verdict = tree_sweep.classify(facts({ is_dirty: true, wip_branches: ['wip/x'] }))

		expect(verdict).toEqual({ action: 'keep', reason: DIRTY })
	})

	it('names the wip/ branch that keeps the commit', () => {
		const verdict = tree_sweep.classify(facts({ wip_branches: ['wip/board'] }))

		expect(verdict.reason).toContain('wip/board')
	})
})

describe('tree_sweep.classify — locks and missing directories', () => {
	it('prunes an unlocked registration whose directory is gone', () => {
		expect(tree_sweep.classify(facts({ exists: false })).action).toBe('prune')
	})

	it('keeps a gone directory locked for another reason', () => {
		expect(tree_sweep.classify(facts({ exists: false }, 'running')).action).toBe('keep')
	})

	it('keeps a present tree locked initializing — an add still building it', () => {
		expect(tree_sweep.classify(facts({ is_in_main: true }, 'initializing')).action).toBe('keep')
	})

	it('keeps a tree locked without a reason', () => {
		expect(tree_sweep.classify(facts({ is_in_main: true }, '')).action).toBe('keep')
	})
})

// A sweep run from inside an agent tree removed that tree, and every later git spawn lost its cwd.
describe('tree_sweep.classify — the tree holding the current directory', () => {
	it('keeps it whatever its commits', () => {
		const verdict = tree_sweep.classify(facts({ is_current: true, is_in_main: true }))

		expect(verdict).toEqual({ action: 'keep', reason: 'contains the current directory' })
	})

	it('keeps a gone-but-current registration out of the prune', () => {
		expect(tree_sweep.classify(facts({ is_current: true, exists: false })).action).toBe('keep')
	})
})

describe('tree_sweep.contains', () => {
	it.each([
		['the tree itself', AGENT, true],
		['a subdirectory', `${AGENT}/scripts/run`, true],
		['a child whose name starts with two dots', `${AGENT}/..cache`, true],
		['a sibling sharing a prefix', `${ROOT}/agent-a10`, false],
		['the parent', ROOT, false],
	])('%s → %s', (_name, directory, expected) => {
		expect(tree_sweep.contains(AGENT, directory)).toBe(expected)
	})
})

// Lanes, tool trees and trees a user made are never candidates, whatever their commits.
describe('tree_sweep.is_agent', () => {
	it.each([
		[AGENT, true],
		['/repo/.kit-lanes/9367', false],
		['/repo-9185', false],
		['/repo/.codex/worktrees/agent-a1', false],
		['/repo/.git/josh/observation-flush/tree', false],
		[`${ROOT}/other`, false],
		[`${ROOT}/agent-a1/nested`, false],
	])('%s → %s', (tree, expected) => {
		expect(tree_sweep.is_agent(tree, ROOT)).toBe(expected)
	})

	it('keeps a tree outside the agent directory even when its HEAD is in main', () => {
		const verdict = tree_sweep.classify(facts({ is_agent: false, is_in_main: true }))

		expect(verdict.action).toBe('keep')
	})
})

describe('tree_sweep.parse', () => {
	const porcelain = [
		'worktree /repo',
		`HEAD ${HEAD}`,
		`branch ${MAIN_BRANCH}`,
		'',
		`worktree ${AGENT}`,
		`HEAD ${HEAD}`,
		`branch ${AGENT_BRANCH}`,
		'locked claude agent',
		'',
		`worktree ${ROOT}/agent-b2`,
		`HEAD ${HEAD}`,
		'detached',
		'locked',
		'prunable gitdir file points to non-existent location',
	].join('\n')

	it('reads every block with its path, HEAD, branch and lock', () => {
		const expected: Array<Registration> = [
			{ path: '/repo', head: HEAD, branch: MAIN_BRANCH, lock: undefined },
			{ path: AGENT, head: HEAD, branch: AGENT_BRANCH, lock: 'claude agent' },
			{ path: `${ROOT}/agent-b2`, head: HEAD, branch: undefined, lock: '' },
		]

		expect(tree_sweep.parse(porcelain)).toEqual(expected)
	})

	it('reads empty output as no registrations', () => {
		expect(tree_sweep.parse('')).toEqual([])
	})
})

describe('tree_sweep.agent_reference', () => {
	it('names the worktree-agent-* branch by its full ref', () => {
		expect(tree_sweep.agent_reference(facts().registration)).toBe(AGENT_BRANCH)
	})

	it.each(['refs/heads/wip/board', MAIN_BRANCH, undefined])('leaves %s alone', (branch) => {
		expect(tree_sweep.agent_reference({ ...facts().registration, branch })).toBeUndefined()
	})
})

describe('tree_sweep.summary and format_row', () => {
	const verdicts = [
		{ action: 'remove', reason: 'r' },
		{ action: 'prune', reason: 'p' },
		{ action: 'keep', reason: 'k' },
	] as const

	it('counts each action and says a dry run acts on nothing', () => {
		const line = tree_sweep.summary(verdicts, 2, false)

		expect(line).toContain('remove: 1 · prune: 1 · keep: 1 · outside: 2')
		expect(line).toContain('dry run')
	})

	it('says applied when --apply ran', () => {
		expect(tree_sweep.summary(verdicts, 0, true)).toContain('applied')
	})

	it('prints the action, the tree name and the reason', () => {
		expect(tree_sweep.format_row(AGENT, { action: 'keep', reason: 'why' })).toBe(
			'keep    agent-a1  why',
		)
	})
})
