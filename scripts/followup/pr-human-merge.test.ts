import { agent_session_role } from '#scripts/agent/agent-session-role'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { read_pull } from '#scripts/gh/git-gh-pr-read'
import type { RestPull } from '#scripts/gh/git-gh-pr-rest'
import { NEEDS_HUMAN_MERGE_LABEL } from '#scripts/issue/issue-labels'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pr_human_merge } from './pr-human-merge'

vi.mock('#scripts/gh/git-gh-command')
vi.mock('#scripts/gh/git-gh-issue-write')
vi.mock('#scripts/gh/git-gh-pr-read')

const PR = 42
const ISSUE = '9901'
const HEAD = 'a'.repeat(40)
const OTHER_HEAD = 'b'.repeat(40)
const REPOSITORY = { full_name: 'joshuafolkken/kit' }
const ARGUMENTS = [String(PR), '--sha', HEAD]
const USAGE = 'usage: josh pr:human-merge'
const NOT_LANE = `PR #${String(PR)} is not a kit lane pull request`

function lane_pull(overrides: Partial<RestPull> = {}): RestPull {
	return {
		number: PR,
		state: 'open',
		body: `closes #${ISSUE}`,
		head: { ref: `${ISSUE}-lane`, sha: HEAD, repo: REPOSITORY },
		base: { ref: 'main', repo: REPOSITORY },
		...overrides,
	}
}

beforeEach(() => {
	vi.resetAllMocks()
	// The suite may itself run inside a lane worker; the person's own session carries no role.
	vi.stubEnv(agent_session_role.KEY, '')
	vi.mocked(read_pull).mockResolvedValue(lane_pull())
	vi.mocked(git_gh_issue_write.read_label_names).mockResolvedValue([NEEDS_HUMAN_MERGE_LABEL])
})

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('pr_human_merge.merge in a launched session', () => {
	it.each(['worker', 'scheduler'])('refuses a %s session before reading anything', async (role) => {
		vi.stubEnv(agent_session_role.KEY, role)

		await expect(pr_human_merge.merge(ARGUMENTS)).rejects.toThrow("a person's own session")
		expect(read_pull).not.toHaveBeenCalled()
		expect(git_gh_command.pr_merge_number).not.toHaveBeenCalled()
	})
})

describe('pr_human_merge.merge', () => {
	it('merges the lane pull request at the head the person was shown', async () => {
		await expect(pr_human_merge.merge(ARGUMENTS)).resolves.toBe(`Merged PR #42 at ${HEAD}`)
		expect(read_pull).toHaveBeenCalledWith(PR)
		expect(git_gh_issue_write.read_label_names).toHaveBeenCalledWith(ISSUE)
		expect(git_gh_command.pr_merge_number).toHaveBeenCalledWith(`${ISSUE}-lane`, PR, HEAD)
	})

	it.each([
		[[String(PR)]],
		[[String(PR), '--sha', 'abc']],
		[['042', '--sha', HEAD]],
		[[...ARGUMENTS, '--yes']],
	])('refuses the arguments %j before reading anything', async (args) => {
		await expect(pr_human_merge.merge(args)).rejects.toThrow(USAGE)
		expect(read_pull).not.toHaveBeenCalled()
	})

	it('refuses a head that moved since the person was shown it', async () => {
		vi.mocked(read_pull).mockResolvedValue(
			lane_pull({ head: { ref: `${ISSUE}-lane`, sha: OTHER_HEAD, repo: REPOSITORY } }),
		)

		await expect(pr_human_merge.merge(ARGUMENTS)).rejects.toThrow('moved')
		expect(git_gh_command.pr_merge_number).not.toHaveBeenCalled()
	})

	it('refuses a closed pull request', async () => {
		vi.mocked(read_pull).mockResolvedValue(lane_pull({ state: 'closed' }))

		await expect(pr_human_merge.merge(ARGUMENTS)).rejects.toThrow('is not open')
	})
})

describe('pr_human_merge.run', () => {
	it('prints the merge and answers 0', async () => {
		const info = vi.spyOn(console, 'info').mockReturnValue()

		await expect(pr_human_merge.run(ARGUMENTS)).resolves.toBe(0)
		expect(info).toHaveBeenCalledWith(`Merged PR #42 at ${HEAD}`)
	})

	it('prints the refusal and answers 1', async () => {
		const error = vi.spyOn(console, 'error').mockReturnValue()

		await expect(pr_human_merge.run([String(PR)])).resolves.toBe(1)
		expect(error).toHaveBeenCalledWith(expect.stringContaining(USAGE))
	})
})

describe('pr_human_merge.merge outside a waiting kit lane', () => {
	it.each([
		[
			'a Dependabot head',
			{ ref: 'dependabot/npm_and_yarn/vite-7.0.0', sha: HEAD, repo: REPOSITORY },
		],
		['another Issue’s lane', { ref: '9902-lane', sha: HEAD, repo: REPOSITORY }],
		['a fork', { ref: `${ISSUE}-lane`, sha: HEAD, repo: { full_name: 'someone/kit' } }],
		['a deleted fork', { ref: `${ISSUE}-lane`, sha: HEAD, repo: undefined }],
	])('refuses %s', async (_name, head) => {
		vi.mocked(read_pull).mockResolvedValue(lane_pull({ head }))

		await expect(pr_human_merge.merge(ARGUMENTS)).rejects.toThrow(NOT_LANE)
		expect(git_gh_command.pr_merge_number).not.toHaveBeenCalled()
	})

	it('refuses a pull request that closes no Issue', async () => {
		vi.mocked(read_pull).mockResolvedValue(lane_pull({ body: 'Bump vite' }))

		await expect(pr_human_merge.merge(ARGUMENTS)).rejects.toThrow(NOT_LANE)
	})

	it('refuses when the Issue does not carry the label', async () => {
		vi.mocked(git_gh_issue_write.read_label_names).mockResolvedValue(['run:lane'])

		await expect(pr_human_merge.merge(ARGUMENTS)).rejects.toThrow(
			`Issue #${ISSUE} does not carry ${NEEDS_HUMAN_MERGE_LABEL}`,
		)
		expect(git_gh_command.pr_merge_number).not.toHaveBeenCalled()
	})

	it('refuses when the labels cannot be read', async () => {
		vi.mocked(git_gh_issue_write.read_label_names).mockResolvedValue(undefined)

		await expect(pr_human_merge.merge(ARGUMENTS)).rejects.toThrow('Cannot read the labels')
		expect(git_gh_command.pr_merge_number).not.toHaveBeenCalled()
	})
})
