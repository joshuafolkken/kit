import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { metrics_approval } from './metrics-approval'

const HARNESS_BRANCH = 'worktree-agent-1'
const BOARD_REF = 'refs/heads/wip/board'

function stage(branch: string, references: string): void {
	vi.spyOn(git_command, 'branch').mockResolvedValue(branch)
	vi.spyOn(git_spawn, 'read').mockResolvedValue(references)
}

beforeEach(() => {
	vi.spyOn(git_command, 'get_default_branch').mockResolvedValue('main')
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('metrics_approval.owner', () => {
	it.each([
		{ name: 'the issue of a numbered branch', branch: '7-lane', references: BOARD_REF, owner: '7' },
		{ name: 'a checked-out wip branch', branch: 'wip/x', references: BOARD_REF, owner: 'wip-x' },
		{
			name: 'a checked-out wip branch whose name starts with a number',
			branch: 'wip/9251-x',
			references: '',
			owner: 'wip-9251-x',
		},
		{
			name: 'the one wip ref at HEAD',
			branch: HARNESS_BRANCH,
			references: BOARD_REF,
			owner: 'wip-board',
		},
	])('names $name', async ({ branch, references, owner }) => {
		stage(branch, references)

		await expect(metrics_approval.owner()).resolves.toBe(owner)
	})

	it.each([
		{ name: 'no wip ref is at HEAD', branch: HARNESS_BRANCH, references: '' },
		{
			name: 'several wip refs are at HEAD',
			branch: HARNESS_BRANCH,
			references: `${BOARD_REF}\nrefs/heads/wip/other`,
		},
		{ name: 'the default branch is checked out', branch: 'main', references: BOARD_REF },
	])('names nothing when $name', async ({ branch, references }) => {
		stage(branch, references)

		await expect(metrics_approval.owner()).resolves.toBeUndefined()
	})
})
