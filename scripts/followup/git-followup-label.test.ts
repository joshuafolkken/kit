import { git_gh_command } from '#scripts/gh/git-gh-command'
import {
	NEEDS_HUMAN_MERGE_LABEL,
	RUN_LANE_LABEL,
	RUN_MANUAL_LABEL,
	RUN_SOLO_LABEL,
} from '#scripts/issue/issue-labels'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { git_followup_label } from './git-followup-label'

vi.mock('#scripts/gh/git-gh-command', () => ({
	git_gh_command: {
		issue_get_labels_and_body: vi.fn(),
		issue_remove_label: vi.fn(),
	},
}))

const ISSUE_NUMBER = '1794'
const IN_PROGRESS = 'in-progress'
// GitHub keeps the casing a label was created with, so a repository that created it before these
// scripts did answers with this spelling for the same label (joshuafolkken/kit#1132).
const CREATED_CASING = 'In-Progress'
const OTHER_LABEL = 'route:split'
const UNREADABLE = /no readable labels/u
const LEAVES_ALONE = 'leaves the issue alone when it does not carry the label'

const mocked_read = vi.mocked(git_gh_command.issue_get_labels_and_body)
const mocked_remove = vi.mocked(git_gh_command.issue_remove_label)

function serve_labels(...names: ReadonlyArray<string>): void {
	mocked_read.mockResolvedValue(JSON.stringify({ labels: names.map((name) => ({ name })) }))
}

beforeEach(() => {
	serve_labels(IN_PROGRESS, OTHER_LABEL)
	mocked_remove.mockResolvedValue()
})

describe('strip_in_progress — the label a merged run no longer holds', () => {
	it('removes the label from the issue', async () => {
		await git_followup_label.strip_in_progress(ISSUE_NUMBER)

		expect(mocked_remove).toHaveBeenCalledWith(ISSUE_NUMBER, IN_PROGRESS)
	})

	// Every stop, merge and close takes its marker off through here; only a person removes
	// `run:manual` (joshuafolkken/kit#9234).
	it.each([RUN_LANE_LABEL, RUN_SOLO_LABEL])('keeps run:manual and %s', async (run_class) => {
		serve_labels(RUN_MANUAL_LABEL, run_class, IN_PROGRESS)

		await git_followup_label.strip_in_progress(ISSUE_NUMBER)

		expect(mocked_remove.mock.calls).toStrictEqual([[ISSUE_NUMBER, IN_PROGRESS]])
	})

	it(LEAVES_ALONE, async () => {
		serve_labels(OTHER_LABEL)

		await git_followup_label.strip_in_progress(ISSUE_NUMBER)

		expect(mocked_remove).not.toHaveBeenCalled()
	})

	it('treats an issue with no labels at all as nothing to do', async () => {
		mocked_read.mockResolvedValue(JSON.stringify({ number: 1794 }))

		await git_followup_label.strip_in_progress(ISSUE_NUMBER)

		expect(mocked_remove).not.toHaveBeenCalled()
	})
})

describe('strip_in_progress — the comparison ignores casing, the removal does not', () => {
	it('matches the label whatever casing GitHub stored it with', async () => {
		serve_labels(CREATED_CASING)

		await git_followup_label.strip_in_progress(ISSUE_NUMBER)

		expect(mocked_remove).toHaveBeenCalledTimes(1)
	})

	// The name travels in the request path, so sending the lowercase constant would ask GitHub to
	// match a spelling nobody read — the removal sends back exactly what the issue answered with.
	it('sends the stored spelling rather than the lowercase name it matched', async () => {
		serve_labels(CREATED_CASING)

		await git_followup_label.strip_in_progress(ISSUE_NUMBER)

		expect(mocked_remove).toHaveBeenCalledWith(ISSUE_NUMBER, CREATED_CASING)
	})
})

describe('strip_in_progress — a gap is never read as "no label"', () => {
	it('throws when the labels could not be read', async () => {
		mocked_read.mockResolvedValue(undefined)

		await expect(git_followup_label.strip_in_progress(ISSUE_NUMBER)).rejects.toThrow(UNREADABLE)
	})

	it('throws when the answer is not JSON at all', async () => {
		mocked_read.mockResolvedValue('gh: Not Found (HTTP 404)')

		await expect(git_followup_label.strip_in_progress(ISSUE_NUMBER)).rejects.toThrow(UNREADABLE)
	})

	it('does not remove anything on an unreadable answer', async () => {
		mocked_read.mockResolvedValue(undefined)

		await expect(git_followup_label.strip_in_progress(ISSUE_NUMBER)).rejects.toThrow(UNREADABLE)
		expect(mocked_remove).not.toHaveBeenCalled()
	})
})

// The human-merge wait is over once the merge it waited on has landed: `followup`'s re-run after a
// person merged closed the issue and left `needs-human-merge` on it.
describe('strip_needs_human_merge — the wait a merged pull request no longer has', () => {
	it('removes the label when the issue carries it', async () => {
		serve_labels(IN_PROGRESS, NEEDS_HUMAN_MERGE_LABEL, OTHER_LABEL)

		await git_followup_label.strip_needs_human_merge(ISSUE_NUMBER)

		expect(mocked_remove.mock.calls).toStrictEqual([[ISSUE_NUMBER, NEEDS_HUMAN_MERGE_LABEL]])
	})

	it(LEAVES_ALONE, async () => {
		serve_labels(IN_PROGRESS, OTHER_LABEL)

		await git_followup_label.strip_needs_human_merge(ISSUE_NUMBER)

		expect(mocked_remove).not.toHaveBeenCalled()
	})

	it('throws and removes nothing on an unreadable answer', async () => {
		mocked_read.mockResolvedValue(undefined)

		await expect(git_followup_label.strip_needs_human_merge(ISSUE_NUMBER)).rejects.toThrow(
			UNREADABLE,
		)
		expect(mocked_remove).not.toHaveBeenCalled()
	})
})

// A run whose pull request named no issue has nothing to strip. It is not a failure: the missing
// number is already reported where the completion report is.
describe('strip_in_progress — no issue number', () => {
	it('reads nothing and removes nothing', async () => {
		await git_followup_label.strip_in_progress(undefined)

		expect(mocked_read).not.toHaveBeenCalled()
		expect(mocked_remove).not.toHaveBeenCalled()
	})
})
