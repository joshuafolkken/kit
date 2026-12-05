import { git_pr_checks_no_runs, NoRunsError } from '#scripts/gh/git-pr-checks-no-runs'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { followup_no_runs } from './followup-no-runs'

// joshuafolkken/kit#9360: a runless head gets one empty commit, cited to the branch's Issue, and a push.

vi.mock('#scripts/git/git-command', () => ({
	git_command: { branch: vi.fn(), push: vi.fn() },
}))

vi.mock('#scripts/git/git-spawn', () => ({ git_spawn: { read: vi.fn() } }))

const branch = vi.mocked(git_command.branch)
const push = vi.mocked(git_command.push)
const read = vi.mocked(git_spawn.read)
const COMMIT = ['commit', '--allow-empty', '-m']
const MESSAGE = 'Start CI on a head GitHub ran no pull_request run for'
const LANE = '9360-lane'
const HEAD = 'abc'

beforeEach(() => {
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	branch.mockReset()
	push.mockReset()
	read.mockReset()
})

describe('followup_no_runs.push_new_commit', () => {
	it('commits an empty commit citing the Issue, pushes it and releases the old head', async () => {
		const release = vi.spyOn(git_pr_checks_no_runs, 'release_head')

		branch.mockResolvedValue(LANE)
		await followup_no_runs.push_new_commit(new NoRunsError(HEAD), LANE)

		expect(read).toHaveBeenCalledExactlyOnceWith([...COMMIT, `${MESSAGE} #9360`])
		expect(push).toHaveBeenCalledOnce()
		expect(read.mock.invocationCallOrder[0]).toBeLessThan(push.mock.invocationCallOrder[0] ?? 0)
		expect(release).toHaveBeenCalledExactlyOnceWith(HEAD)
	})

	it('cites nothing on a branch without an Issue', async () => {
		branch.mockResolvedValue('main')

		await followup_no_runs.push_new_commit(new NoRunsError(HEAD), 'main')

		expect(read).toHaveBeenCalledWith([...COMMIT, MESSAGE])
	})

	it('keeps the error, committing nothing, when the wait is on another branch', async () => {
		const error = new NoRunsError(HEAD)

		branch.mockResolvedValue('main')

		await expect(followup_no_runs.push_new_commit(error, LANE)).rejects.toBe(error)
		expect(read).not.toHaveBeenCalled()
		expect(push).not.toHaveBeenCalled()
	})
})
