import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { issue_state_cli, type StateRead } from '#scripts/issue/issue-state-cli'
import { review_final_round } from '#scripts/review/review-final-round'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_park } from './run-park'
import { run_park_cli } from './run-park-cli'
import { run_park_release } from './run-park-release'

const ISSUE = '4132'
const LABEL = 'needs-decision'
const STALLED = 'run:stalled'
const DIRECTORY = '/lane/4132'
const CLEAR_ARGV = [ISSUE, '--clear']

function state_of(labels: ReadonlyArray<string>): StateRead {
	return { kind: 'state', state: { state: 'OPEN', labels, is_human_review: false } }
}

beforeEach(() => {
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
	vi.spyOn(git_gh_issue_write, 'issue_clear_label').mockResolvedValue(true)
	vi.spyOn(run_park, 'clear').mockImplementation(() => undefined)
	vi.spyOn(run_park_release, 'release').mockResolvedValue(0)
	vi.spyOn(review_final_round, 'grant').mockImplementation(() => undefined)
	vi.spyOn(issue_state_cli, 'read_issue').mockResolvedValue(state_of([LABEL]))
})

describe('run:park --clear', () => {
	it('removes needs-decision and the record', async () => {
		await expect(run_park_cli.run(CLEAR_ARGV, DIRECTORY)).resolves.toBe(0)
		expect(git_gh_issue_write.issue_clear_label).toHaveBeenCalledWith(ISSUE, LABEL)
		expect(run_park.clear).toHaveBeenCalledWith(ISSUE, DIRECTORY)
		expect(run_park_release.release).not.toHaveBeenCalled()
	})

	// joshuafolkken/kit#9267: the owner's answer opens one more final round where both were spent.
	it('grants one more final review round', async () => {
		await expect(run_park_cli.run(CLEAR_ARGV, DIRECTORY)).resolves.toBe(0)
		expect(review_final_round.grant).toHaveBeenCalledWith(Number(ISSUE), DIRECTORY)
	})

	// `issue_clear_label` answers `true` for a label that is already off, so the clear succeeds.
	it('fails when the label is still on, and clears the record anyway', async () => {
		vi.mocked(git_gh_issue_write.issue_clear_label).mockResolvedValue(false)

		await expect(run_park_cli.run(CLEAR_ARGV, DIRECTORY)).resolves.toBe(1)
		expect(run_park.clear).toHaveBeenCalledWith(ISSUE, DIRECTORY)
	})

	it('refuses a clear with no issue', async () => {
		await expect(run_park_cli.run(['--clear'], DIRECTORY)).resolves.toBe(1)
		expect(git_gh_issue_write.issue_clear_label).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#9807: a consultation session has no other josh command for `run:stalled`.
describe('run:park --clear on run:stalled', () => {
	it('removes run:stalled too', async () => {
		await expect(run_park_cli.run(CLEAR_ARGV, DIRECTORY)).resolves.toBe(0)
		expect(git_gh_issue_write.issue_clear_label).toHaveBeenCalledWith(ISSUE, STALLED)
	})

	it('grants no final review round for a run:stalled-only park', async () => {
		vi.mocked(issue_state_cli.read_issue).mockResolvedValue(state_of([STALLED]))

		await expect(run_park_cli.run(CLEAR_ARGV, DIRECTORY)).resolves.toBe(0)
		expect(review_final_round.grant).not.toHaveBeenCalled()
	})

	it('fails when only run:stalled is still on', async () => {
		vi.mocked(git_gh_issue_write.issue_clear_label).mockImplementation(
			async (_issue, label) => label !== STALLED,
		)

		await expect(run_park_cli.run(CLEAR_ARGV, DIRECTORY)).resolves.toBe(1)
	})
})
