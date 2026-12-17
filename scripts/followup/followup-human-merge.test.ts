import { git_gh_command } from '#scripts/gh/git-gh-command'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { git_gh_issue_read } from '#scripts/gh/git-gh-issue-read'
import { require_pr_number } from '#scripts/gh/git-gh-pr-read'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { main_merge, type MergeOutcome } from '#scripts/git/main-merge'
import { NEEDS_HUMAN_MERGE_LABEL } from '#scripts/issue/issue-labels'
import { run_ship_behind_default } from '#scripts/run/ship/run-ship-behind-default'
import { beforeEach, expect, it, vi } from 'vitest'
import { followup_human_merge, HumanMergeRequiredError } from './followup-human-merge'

vi.mock('#scripts/gh/git-gh-command')
vi.mock('#scripts/gh/git-gh-exec')
vi.mock('#scripts/gh/git-gh-issue-read')
vi.mock('#scripts/gh/git-gh-pr-read')
vi.mock('#scripts/git/git-command')
vi.mock('#scripts/git/git-spawn')
vi.mock('#scripts/git/main-merge')
vi.mock('#scripts/run/ship/run-ship-behind-default')

const BRANCH = 'feature'
const ISSUE = '6221'
const LANE_BRANCH = '6221-lane'
const PR = 42
const URL = 'https://github.com/owner/repo/pull/42'
const WORKFLOW = '.github/workflows/ci.yml'
const SOURCE = 'src/main.ts'
const HEAD = 'checked-head'
const BASE = 'base-head'
const PULL = JSON.stringify({ base: { sha: BASE }, head: { sha: HEAD } })
const DIFF = ['diff', '--name-only', '--no-renames', '--no-relative', '-z', `${BASE}...${HEAD}`]
const FETCH = ['fetch', '--no-tags', 'origin', BASE, HEAD]
const HEAD_CHANGED = 'head changed'
const API_FAILURE = 'API unavailable'
const GIT_FAILURE = 'git unavailable'
// GitHub's comparison listing stops at 300 files; the listing has to see past it.
const PAST_COMPARISON_LIMIT = 534

function mock_paths(paths: Array<string>): void {
	vi.mocked(git_spawn.read).mockResolvedValue(paths.map((path) => `${path}\0`).join(''))
}

function many_sources(count: number): Array<string> {
	return Array.from({ length: count }, (_, index) => `src/file-${String(index)}.ts`)
}

function mock_head(head_sha: string): void {
	vi.mocked(git_gh_command.pr_get_merge_state).mockResolvedValue({
		is_merged: false,
		merged_at: undefined,
		head_sha,
		merge_state_status: undefined,
	})
}

beforeEach(() => {
	vi.resetAllMocks()
	vi.mocked(require_pr_number).mockResolvedValue(PR)
	vi.mocked(git_gh_exec.exec_gh_api).mockResolvedValue(PULL)
	mock_paths([])
	vi.mocked(git_gh_command.pr_get_url).mockResolvedValue(URL)
	vi.mocked(git_gh_command.issue_add_label).mockResolvedValue(true)
	vi.mocked(git_gh_issue_read.issue_get_body_classified).mockResolvedValue({
		kind: 'read',
		text: '',
	})
})

it.each([[[WORKFLOW]], [[SOURCE, WORKFLOW]], [[...many_sources(PAST_COMPARISON_LIMIT), WORKFLOW]]])(
	'requires a human for a workflow path anywhere in the diff: %#',
	async (paths) => {
		mock_paths(paths)

		await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE)).rejects.toThrow(
			HumanMergeRequiredError,
		)
		expect(git_gh_command.label_ensure).toHaveBeenCalledWith(
			expect.objectContaining({ name: NEEDS_HUMAN_MERGE_LABEL }),
		)
		expect(git_gh_command.issue_add_label).toHaveBeenCalledWith(ISSUE, NEEDS_HUMAN_MERGE_LABEL)
	},
)

it('prints the PR URL and manual next action through the successful stop', async () => {
	mock_paths([WORKFLOW])

	await expect(followup_human_merge.assert_allowed(LANE_BRANCH, ISSUE)).rejects.toThrow(
		`${URL} (head ${HEAD})\nRead the diff on GitHub and merge the pull request there, or type \`<N> マージして\` (or \`merge <N>\`)`,
	)
})

it('names the human-merge route for a merge line the person already typed', async () => {
	mock_paths([WORKFLOW])

	await expect(followup_human_merge.assert_allowed(LANE_BRANCH, ISSUE)).rejects.toThrow(
		'run `pnpm josh pr:human-merge <N>` — do not ask for the line again.',
	)
})

// `josh pr:human-merge` refuses a head that is not the kit lane branch of the Issue it closes.
it.each([
	['an add-on or prrun branch', BRANCH, ISSUE],
	['another Issue’s lane branch', LANE_BRANCH, '6222'],
])('offers only the GitHub merge for %s', async (_name, branch, issue) => {
	mock_paths([WORKFLOW])
	const stop = followup_human_merge.assert_allowed(branch, issue)

	await expect(stop).rejects.toThrow(
		`${URL} (head ${HEAD})\nRead the diff on GitHub and merge the pull request there.\nIf the default branch moves`,
	)
	await expect(stop).rejects.not.toThrow('マージして')
})

it.each([
	[[]],
	[[SOURCE]],
	[['.github/workflows-other/ci.yml']],
	[many_sources(PAST_COMPARISON_LIMIT)],
])('allows a PR without workflow changes, whatever its size: %#', async (paths) => {
	mock_paths(paths)

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE)).resolves.toBeUndefined()
	expect(git_gh_command.issue_add_label).not.toHaveBeenCalled()
	expect(git_spawn.read_remote).toHaveBeenCalledWith(FETCH)
	expect(git_spawn.read).toHaveBeenCalledWith(DIFF)
})

it.each([
	['fetch', git_spawn.read_remote],
	['diff', git_spawn.read],
])('refuses a merge when the %s of the complete listing fails', async (_, step) => {
	vi.mocked(step).mockRejectedValue(new Error(GIT_FAILURE))

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE)).rejects.toThrow(GIT_FAILURE)
	expect(git_gh_command.issue_add_label).not.toHaveBeenCalled()
})

it('propagates API failures instead of authorizing the merge', async () => {
	vi.mocked(git_gh_exec.exec_gh_api).mockRejectedValue(new Error(API_FAILURE))

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE)).rejects.toThrow(API_FAILURE)
})

it('uses the PR closing Issue when none was passed', async () => {
	mock_paths([WORKFLOW])
	vi.mocked(git_gh_command.pr_get_body).mockResolvedValue(`closes #${ISSUE}`)

	await expect(followup_human_merge.assert_allowed(BRANCH, undefined)).rejects.toThrow(
		HumanMergeRequiredError,
	)
	expect(git_gh_command.issue_add_label).toHaveBeenCalledWith(ISSUE, NEEDS_HUMAN_MERGE_LABEL)
})

it('offers the merge line for a lane branch of the Issue the PR closes when none was passed', async () => {
	mock_paths([WORKFLOW])
	vi.mocked(git_gh_command.pr_get_body).mockResolvedValue(`closes #${ISSUE}`)

	await expect(followup_human_merge.assert_allowed(LANE_BRANCH, undefined)).rejects.toThrow(
		'run `pnpm josh pr:human-merge <N>`',
	)
})

it('does not silently lose a failed label application', async () => {
	mock_paths([WORKFLOW])
	vi.mocked(git_gh_command.issue_add_label).mockResolvedValue(false)

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE)).rejects.toThrow(
		'Could not label',
	)
})

it('refuses a head change during the file read', async () => {
	mock_head('new-head')

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE, HEAD)).rejects.toThrow(
		HEAD_CHANGED,
	)
})

it('allows the exact checked head when its complete diff has no workflow', async () => {
	mock_head(HEAD)

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE, HEAD)).resolves.toBeUndefined()
})

it('checks the immutable head diff when the PR moves away and back during its read', async () => {
	mock_paths([WORKFLOW])
	mock_head(HEAD)

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE, HEAD)).rejects.toThrow(
		HumanMergeRequiredError,
	)
	expect(git_spawn.read).toHaveBeenCalledWith(DIFF)
})

it('refuses a PR snapshot that does not match the checked head', async () => {
	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE, 'another-head')).rejects.toThrow(
		HEAD_CHANGED,
	)
	expect(git_gh_exec.exec_gh_api).toHaveBeenCalledOnce()
	expect(git_spawn.read).not.toHaveBeenCalled()
})

it.each(['not JSON', '{}', '{"base":{"sha":""},"head":{"sha":""}}'])(
	'refuses unreadable comparison commits: %s',
	async (raw) => {
		vi.mocked(git_gh_exec.exec_gh_api).mockResolvedValue(raw)

		await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE)).rejects.toThrow(
			'comparison commits',
		)
	},
)

// joshuafolkken/kit#9148: the Issue's adopt-branch row names a wip commit the PR head must contain.
const ADOPTED_SHA = 'abc1234'
const ADOPT_ROW = `- 取り込むブランチ: wip/x @ ${ADOPTED_SHA}`
const ANCESTOR_PROBE = ['merge-base', '--is-ancestor', ADOPTED_SHA, HEAD]

function mock_ancestor(is_contained: boolean): void {
	vi.mocked(git_gh_issue_read.issue_get_body_classified).mockResolvedValue({
		kind: 'read',
		text: `## 背景\n\n${ADOPT_ROW}`,
	})
	vi.mocked(git_spawn.read).mockImplementation(async (arguments_) => {
		if (is_contained || arguments_.join(' ') !== ANCESTOR_PROBE.join(' ')) return ''

		throw new Error('exit 1')
	})
}

it('refuses a PR whose head lacks the adopted wip commit', async () => {
	mock_ancestor(false)

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE)).rejects.toThrow(
		`PR lacks the adopted wip commit ${ADOPTED_SHA}`,
	)
	expect(git_spawn.read).toHaveBeenCalledWith(ANCESTOR_PROBE)
})

it('allows a PR whose head contains the adopted wip commit', async () => {
	mock_ancestor(true)

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE)).resolves.toBeUndefined()
	expect(git_spawn.read).toHaveBeenCalledWith(ANCESTOR_PROBE)
})

// joshuafolkken/kit#9829: a default branch that moved since the last CI is merged once before the wait.
function mock_catch_up(input: {
	local_head: string
	is_ahead: boolean
	outcome: MergeOutcome
}): void {
	mock_paths([WORKFLOW])
	mock_head(HEAD)
	vi.mocked(git_command.head_commit).mockResolvedValue(input.local_head)
	vi.mocked(run_ship_behind_default.is_merge_ahead).mockResolvedValue(input.is_ahead)
	vi.mocked(main_merge.merge).mockResolvedValue(input.outcome)
}

const MERGED: MergeOutcome = { kind: 'merged', branch: 'main' }

it('merges a moved default branch once, pushes, and ends for a rerun instead of waiting', async () => {
	mock_catch_up({ local_head: HEAD, is_ahead: true, outcome: MERGED })

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE, HEAD)).rejects.toThrow(
		'merged it once and pushed',
	)
	expect(main_merge.merge).toHaveBeenCalledOnce()
	expect(git_command.push).toHaveBeenCalledOnce()
	expect(git_gh_command.issue_add_label).not.toHaveBeenCalled()
})

it.each([
	['the default branch has not moved', { local_head: HEAD, is_ahead: false, outcome: MERGED }],
	[
		'the local HEAD is not the checked head',
		{ local_head: 'other', is_ahead: true, outcome: MERGED },
	],
	[
		'the merge is refused',
		{ local_head: HEAD, is_ahead: true, outcome: { kind: 'refused', message: 'dirty' } as const },
	],
])('waits for the human merge as before when %s', async (_, input) => {
	mock_catch_up(input)

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE, HEAD)).rejects.toThrow(
		HumanMergeRequiredError,
	)
	expect(git_command.push).not.toHaveBeenCalled()
})

it('aborts a conflicting merge and hands the wait to a person', async () => {
	mock_catch_up({ local_head: HEAD, is_ahead: true, outcome: { kind: 'conflict', files: ['a'] } })

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE, HEAD)).rejects.toThrow(
		HumanMergeRequiredError,
	)
	expect(git_spawn.read).toHaveBeenCalledWith(['merge', '--abort'])
	expect(git_command.push).not.toHaveBeenCalled()
})

it('never catches up a PR that merges without a person', async () => {
	mock_head(HEAD)
	vi.mocked(run_ship_behind_default.is_merge_ahead).mockResolvedValue(true)

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE, HEAD)).resolves.toBeUndefined()
	expect(main_merge.merge).not.toHaveBeenCalled()
})

it('tells the person to rerun followup when the default branch moves before the merge', async () => {
	mock_paths([WORKFLOW])

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE)).rejects.toThrow(
		'rerun `pnpm josh followup` first',
	)
})

it('refuses a PR whose Issue body cannot be read rather than reading it as no row', async () => {
	vi.mocked(git_gh_issue_read.issue_get_body_classified).mockResolvedValue({
		kind: 'unreadable',
		reason: 'unreachable',
		status: undefined,
	})

	await expect(followup_human_merge.assert_allowed(BRANCH, ISSUE)).rejects.toThrow(
		`could not read #${ISSUE}'s body`,
	)
})
