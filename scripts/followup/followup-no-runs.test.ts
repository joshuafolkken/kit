import { NoRunsError } from '#scripts/gh/git-pr-checks-no-runs'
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

beforeEach(() => {
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	branch.mockReset()
	push.mockReset()
	read.mockReset()
})

describe('followup_no_runs.push_new_commit', () => {
	it('commits an empty commit citing the Issue, then pushes it', async () => {
		branch.mockResolvedValue('9360-lane')

		await followup_no_runs.push_new_commit(new NoRunsError('abc'))

		expect(read).toHaveBeenCalledExactlyOnceWith([...COMMIT, `${MESSAGE} #9360`])
		expect(push).toHaveBeenCalledOnce()
		expect(read.mock.invocationCallOrder[0]).toBeLessThan(push.mock.invocationCallOrder[0] ?? 0)
	})

	it('cites nothing on a branch without an Issue', async () => {
		branch.mockResolvedValue('main')

		await followup_no_runs.push_new_commit(new NoRunsError('abc'))

		expect(read).toHaveBeenCalledWith([...COMMIT, MESSAGE])
	})
})
