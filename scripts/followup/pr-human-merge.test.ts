import { agent_session_role } from '#scripts/agent/agent-session-role'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { read_pull } from '#scripts/gh/git-gh-pr-read'
import type { RestPull } from '#scripts/gh/git-gh-pr-rest'
import { NEEDS_HUMAN_MERGE_LABEL } from '#scripts/issue/issue-labels'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pr_human_merge } from './pr-human-merge'

vi.mock('#scripts/gh/git-gh-command')
vi.mock('#scripts/gh/git-gh-exec')
vi.mock('#scripts/gh/git-gh-issue-write')
vi.mock('#scripts/gh/git-gh-pr-read')

const PR = 42
const ISSUE = '9901'
const HEAD = 'a'.repeat(40)
const OTHER_HEAD = 'b'.repeat(40)
const REPOSITORY = { full_name: 'joshuafolkken/kit' }
const PROMPTED_AT = '2026-12-17T09:40:45.500Z'
const PUSHED_AT = '2026-12-17T09:40:43Z'
const AT_FLAG = '--prompted-at'
const ARGUMENTS = [String(PR), AT_FLAG, PROMPTED_AT]
const MOVED = "moved after the person's line"
const LANE_REFERENCE = encodeURIComponent(`refs/heads/${ISSUE}-lane`)
const UNREAD_PUSH = 'Cannot read when the head of PR #42 was pushed'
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

function answer_activity(entries: ReadonlyArray<Record<string, unknown>>): void {
	vi.mocked(git_gh_exec.exec_gh_api).mockResolvedValue(JSON.stringify(entries))
}

beforeEach(() => {
	vi.resetAllMocks()
	// The suite may itself run inside a lane worker; the person's own session carries no role.
	vi.stubEnv(agent_session_role.KEY, '')
	vi.mocked(read_pull).mockResolvedValue(lane_pull())
	vi.mocked(git_gh_issue_write.read_label_names).mockResolvedValue([NEEDS_HUMAN_MERGE_LABEL])
	answer_activity([{ after: HEAD, timestamp: PUSHED_AT }])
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
		[[String(PR), '--sha', HEAD]],
		[['042', AT_FLAG, PROMPTED_AT]],
		[[String(PR), AT_FLAG, '2026-13-45T99:99:99Z']],
		[[...ARGUMENTS, '--yes']],
	])('refuses the arguments %j before reading anything', async (args) => {
		await expect(pr_human_merge.merge(args)).rejects.toThrow(USAGE)
		expect(read_pull).not.toHaveBeenCalled()
	})
})

describe('pr_human_merge.merge binds the head to the person’s prompt time', () => {
	it('reads the branch’s last GitHub-recorded change', async () => {
		await pr_human_merge.merge(ARGUMENTS)

		expect(git_gh_exec.exec_gh_api).toHaveBeenCalledWith({
			path: expect.stringContaining(`activity?ref=${LANE_REFERENCE}`),
		})
	})

	it.each([
		['a push after the prompt', [{ after: HEAD, timestamp: '2026-12-17T09:40:46Z' }]],
		['a push in the prompt’s own second', [{ after: HEAD, timestamp: '2026-12-17T09:40:45Z' }]],
		['a last change that left another head', [{ after: OTHER_HEAD, timestamp: PUSHED_AT }]],
	])('refuses %s as a moved head', async (_name, entries) => {
		answer_activity(entries)

		await expect(pr_human_merge.merge(ARGUMENTS)).rejects.toThrow(MOVED)
		expect(git_gh_command.pr_merge_number).not.toHaveBeenCalled()
	})

	it.each([
		['no recorded change', []],
		['an unreadable time', [{ after: HEAD, timestamp: 'soon' }]],
		['an entry without a time', [{ after: HEAD }]],
	])('fails closed on %s', async (_name, entries) => {
		answer_activity(entries)

		await expect(pr_human_merge.merge(ARGUMENTS)).rejects.toThrow(UNREAD_PUSH)
		expect(git_gh_command.pr_merge_number).not.toHaveBeenCalled()
	})

	it('fails closed when the activity cannot be read', async () => {
		vi.mocked(git_gh_exec.exec_gh_api).mockRejectedValue(new Error('HTTP 502'))

		await expect(pr_human_merge.merge(ARGUMENTS)).rejects.toThrow(UNREAD_PUSH)
		expect(git_gh_command.pr_merge_number).not.toHaveBeenCalled()
	})
})

describe('pr_human_merge.merge on a closed pull request', () => {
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
