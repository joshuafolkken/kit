import { epic_close } from '#scripts/epic/epic-close'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import type { PrStateSnapshot } from '#scripts/gh/git-pr-checks'
import { deferred_answer, type DeferredAnswer } from '#scripts/git/deferred-answer-fixture'
import { git_notify, type GitNotifyConfig } from '#scripts/notify/git-notify'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { git_followup_issue_close } from './git-followup-issue-close'
import { git_followup_label } from './git-followup-label'
import { git_followup_stages } from './git-followup-stages'
import {
	git_pr_followup_wrapup,
	post_notify_issue,
	type WrapupInput,
} from './git-pr-followup-wrapup'

vi.mock('#scripts/gh/git-gh-command', () => ({
	git_gh_command: {
		issue_view_json: vi.fn(),
		issue_edit_body: vi.fn(),
		issue_comment: vi.fn(),
		pr_comment: vi.fn(),
		pr_merge: vi.fn(),
	},
}))

vi.mock('./git-followup-label', () => ({
	git_followup_label: { strip_in_progress: vi.fn(), strip_needs_human_merge: vi.fn() },
}))

vi.mock('./git-followup-issue-close', () => ({
	git_followup_issue_close: { ensure_issue_closed: vi.fn(), CLOSE_RECOVERY: 'close by hand' },
}))

vi.mock('#scripts/epic/epic-close', () => ({
	epic_close: { close_completed_epics: vi.fn() },
}))

vi.mock('#scripts/notify/git-notify', () => ({
	git_notify: { build_completion_comment_body: vi.fn().mockReturnValue('completion body') },
}))

const NOTIFY_CONFIG: GitNotifyConfig = { target: 'issue', message: 'done', mentions: [] }
const GATEWAY_ERROR = '502 Bad Gateway'
const CHECKED_HEAD_SHA = 'c0ffee1'
const CHECKED: PrStateSnapshot = {
	rollup: [],
	merge_state_status: 'CLEAN',
	review_decision: undefined,
	head_sha: CHECKED_HEAD_SHA,
}

const BASE_INPUT: WrapupInput = {
	branch_name: 'feature-branch',
	issue_number: '42',
	closes_number: '42',
	notify_config: NOTIFY_CONFIG,
	pr_url: 'https://github.com/owner/repo/pull/7',
	should_merge: true,
	report_notes: [],
	checked: CHECKED,
	wait_for_green: vi.fn(),
	send_completion: vi.fn().mockResolvedValue(undefined),
}

const mocked_get_body = vi.mocked(git_gh_command.issue_view_json)
const mocked_edit_body = vi.mocked(git_gh_command.issue_edit_body)
const mocked_comment = vi.mocked(git_gh_command.issue_comment)
const mocked_close_epics = vi.mocked(epic_close.close_completed_epics)
const mocked_strip_label = vi.mocked(git_followup_label.strip_in_progress)
const mocked_strip_wait = vi.mocked(git_followup_label.strip_needs_human_merge)
const mocked_ensure_closed = vi.mocked(git_followup_issue_close.ensure_issue_closed)

async function run_wrapup(input: Partial<WrapupInput>): Promise<void> {
	await git_pr_followup_wrapup.run_wrapup(
		{ ...BASE_INPUT, ...input },
		git_followup_stages.new_log(),
	)
}

// The guard prints a failure and its recovery line as they happen, so what a caller can assert on is
// everything that was warned rather than one call of it.
function warned_text(): string {
	return vi
		.mocked(console.warn)
		.mock.calls.map(([line]) => String(line))
		.join('\n')
}

beforeEach(() => {
	vi.spyOn(console, 'warn').mockImplementation(() => undefined)
	mocked_get_body.mockResolvedValue('{"body":"existing content"}')
	mocked_comment.mockResolvedValue('')
	mocked_close_epics.mockResolvedValue()
	mocked_strip_label.mockResolvedValue()
	mocked_strip_wait.mockResolvedValue()
	mocked_ensure_closed.mockResolvedValue()
	vi.mocked(git_gh_command.pr_merge).mockResolvedValue()
})

// #4036: the merge names the head the merge gate passed, never whatever the branch points at by then.
describe('run_wrapup — the merge', () => {
	it('merges the head the merge gate checked', async () => {
		await run_wrapup({ should_merge: true })

		expect(vi.mocked(git_gh_command.pr_merge)).toHaveBeenCalledWith(
			BASE_INPUT.branch_name,
			CHECKED_HEAD_SHA,
		)
	})
})

it('stops a workflow PR before sending completion, merging or cleaning up', async () => {
	const refusal = new Error('Read the diff on GitHub and merge there')
	const before_merge = vi.fn().mockRejectedValue(refusal)

	await expect(run_wrapup({ before_merge })).rejects.toBe(refusal)
	expect(before_merge).toHaveBeenCalledExactlyOnceWith(CHECKED_HEAD_SHA)
	expect(BASE_INPUT.send_completion).not.toHaveBeenCalled()
	expect(git_gh_command.pr_merge).not.toHaveBeenCalled()
	expect(mocked_ensure_closed).not.toHaveBeenCalled()
	expect(mocked_strip_label).not.toHaveBeenCalled()
})

// joshuafolkken/kit#2770: GitHub stopped applying `closes #N` on some merges, so a merged run confirms
// the issue closed; a run that merged nothing leaves the open issue alone.
describe('run_wrapup — the merged issue close', () => {
	it('confirms the issue closed on a merged run', async () => {
		await run_wrapup({ should_merge: true })

		expect(mocked_ensure_closed).toHaveBeenCalledWith({
			issue_number: BASE_INPUT.issue_number,
			pr_url: BASE_INPUT.pr_url,
		})
	})

	it('leaves the issue alone on a run that merged nothing', async () => {
		await run_wrapup({ should_merge: false })

		expect(mocked_ensure_closed).not.toHaveBeenCalled()
	})

	it('acts on the body closes number, never the invocation number', async () => {
		await run_wrapup({ should_merge: true, issue_number: '42', closes_number: undefined })

		expect(mocked_ensure_closed).toHaveBeenCalledWith({
			issue_number: undefined,
			pr_url: BASE_INPUT.pr_url,
		})
	})

	it('reports a failed close with its recovery instead of failing the merged run', async () => {
		mocked_ensure_closed.mockRejectedValue(new Error(GATEWAY_ERROR))

		await run_wrapup({ should_merge: true })

		expect(warned_text()).toContain('The merged issue close failed')
		expect(warned_text()).toContain(git_followup_issue_close.CLOSE_RECOVERY)
	})
})

describe('post_notify_issue — blank body uses edit, non-blank uses comment', () => {
	const ISSUE_NUMBER = '42'
	const NOTIFY_BODY = 'Completion notification'

	it('calls issue_edit_body when issue body is blank', async () => {
		mocked_get_body.mockResolvedValue('{"body":"","author_association":"OWNER"}')
		mocked_edit_body.mockResolvedValue('')

		await post_notify_issue({ issue_number: ISSUE_NUMBER, body: NOTIFY_BODY })

		expect(mocked_edit_body).toHaveBeenCalledWith(ISSUE_NUMBER, NOTIFY_BODY, undefined)
		expect(mocked_comment).not.toHaveBeenCalled()
	})

	it('calls issue_comment when issue body is non-blank', async () => {
		await post_notify_issue({ issue_number: ISSUE_NUMBER, body: NOTIFY_BODY })

		expect(mocked_comment).toHaveBeenCalledWith(ISSUE_NUMBER, NOTIFY_BODY, undefined)
		expect(mocked_edit_body).not.toHaveBeenCalled()
	})

	it('falls back to issue_comment when body fetch fails (undefined)', async () => {
		mocked_get_body.mockResolvedValue(undefined)

		await post_notify_issue({ issue_number: ISSUE_NUMBER, body: NOTIFY_BODY })

		expect(mocked_comment).toHaveBeenCalledWith(ISSUE_NUMBER, NOTIFY_BODY, undefined)
		expect(mocked_edit_body).not.toHaveBeenCalled()
	})

	it('throws when issue_number is undefined', async () => {
		await expect(post_notify_issue({ issue_number: undefined, body: NOTIFY_BODY })).rejects.toThrow(
			'Issue number is required for issue notification.',
		)
	})
})

// joshuafolkken/kit#1539: the merge has landed by the time these steps run, so a failure in one of
// them is cleanup that did not finish — not a run that failed.
describe('run_wrapup — a step that fails after the merge', () => {
	const FAILURE = new Error(GATEWAY_ERROR)

	it('does not reject when the completion comment fails', async () => {
		mocked_comment.mockRejectedValue(FAILURE)

		await expect(run_wrapup({})).resolves.toBeUndefined()
	})

	it('still closes the epic after the completion comment failed', async () => {
		mocked_comment.mockRejectedValue(FAILURE)

		await run_wrapup({})

		expect(mocked_close_epics).toHaveBeenCalledOnce()
	})

	it('does not reject when the invocation carried no issue number', async () => {
		await expect(run_wrapup({ issue_number: undefined })).resolves.toBeUndefined()
	})

	it('reports the failure rather than swallowing it', async () => {
		mocked_comment.mockRejectedValue(FAILURE)

		await run_wrapup({})

		expect(warned_text()).toContain('The completion comment')
	})

	it('does not reject when the epic close fails', async () => {
		mocked_close_epics.mockRejectedValue(FAILURE)

		await expect(run_wrapup({})).resolves.toBeUndefined()
	})
})

// The same guard, on the step joshuafolkken/kit#1794 added: it is the last of the three to be
// written, so a run that reported it as done because it threw would be the defect in reverse.
describe('run_wrapup — a label removal that fails after the merge', () => {
	const FAILURE = new Error(GATEWAY_ERROR)

	beforeEach(() => {
		mocked_strip_label.mockRejectedValue(FAILURE)
	})

	it('does not reject', async () => {
		await expect(run_wrapup({})).resolves.toBeUndefined()
	})

	it('names the step and the command that finishes it by hand', async () => {
		await run_wrapup({})

		expect(warned_text()).toContain('The `in-progress` label removal')
		expect(warned_text()).toContain('labels/in-progress')
	})

	it('still posts the completion comment', async () => {
		await run_wrapup({})

		expect(mocked_comment).toHaveBeenCalledOnce()
	})
})

// joshuafolkken/kit#1794: `in-progress` says a run is holding the issue, and a merged run is not.
describe('run_wrapup — the in-progress label', () => {
	it('strips it from the issue the run merged', async () => {
		await run_wrapup({})

		expect(mocked_strip_label).toHaveBeenCalledWith(BASE_INPUT.issue_number)
	})

	// Without a merge the issue is still open and a run may still be holding it, so taking the mark
	// off would say the opposite of what is true.
	it('leaves it alone on a run that merged nothing', async () => {
		await run_wrapup({ should_merge: false })

		expect(mocked_strip_label).not.toHaveBeenCalled()
	})
})

// `followup` stopped at the human merge and labelled the issue `needs-human-merge`; the person merged
// and re-ran it, and the merged run closed the issue but kept the label.
describe('run_wrapup — the needs-human-merge label', () => {
	it('takes the wait off once this run merged the pull request', async () => {
		await run_wrapup({})

		expect(mocked_strip_wait).toHaveBeenCalledWith(BASE_INPUT.issue_number)
	})

	it('strips it on a re-run that found the pull request already merged', async () => {
		await run_wrapup({ is_merged: true })

		expect(mocked_strip_wait).toHaveBeenCalledWith(BASE_INPUT.issue_number)
		expect(git_gh_command.pr_merge).not.toHaveBeenCalled()
	})

	it('keeps the wait while nothing has merged', async () => {
		await run_wrapup({ should_merge: false })

		expect(mocked_strip_wait).not.toHaveBeenCalled()
	})

	it('names the step and the command that finishes it by hand when the removal fails', async () => {
		mocked_strip_wait.mockRejectedValue(new Error(GATEWAY_ERROR))

		await run_wrapup({})

		expect(warned_text()).toContain('The `needs-human-merge` label removal failed')
		expect(warned_text()).toContain('labels/needs-human-merge')
	})
})

// joshuafolkken/kit#1446: the completion comment and the epic auto-close need nothing from one
// another, and measured serially they were 1.9 s and 3.1 s of `followup`'s own clock. Observed by
// answering the comment last and asking whether the auto-close had already gone out — the property,
// not a duration a mocked call cannot supply.
describe('run_wrapup — the steps after the merge', () => {
	let comment_post: DeferredAnswer<string>

	beforeEach(() => {
		comment_post = deferred_answer<string>()
		mocked_comment.mockReturnValue(comment_post.promise)
	})

	it('issues the epic auto-close while the completion comment is still outstanding', async () => {
		const run = run_wrapup({})

		await vi.waitFor(() => {
			expect(mocked_close_epics).toHaveBeenCalledOnce()
		})
		comment_post.answer('')
		await run
	})

	it('issues the label removal while the completion comment is still outstanding', async () => {
		const run = run_wrapup({})

		await vi.waitFor(() => {
			expect(mocked_strip_label).toHaveBeenCalledOnce()
		})
		comment_post.answer('')
		await run
	})

	// The serial path, kept on purpose: without `is_merged` the auto-close returns at once, so there
	// is nothing to overlap, and a failure there must still end the run.
	it('keeps them in sequence on a run that merged nothing', async () => {
		const run = run_wrapup({ should_merge: false })

		await vi.waitFor(() => {
			expect(mocked_comment).toHaveBeenCalledOnce()
		})

		expect(mocked_close_epics).not.toHaveBeenCalled()
		comment_post.answer('')
		await run

		expect(mocked_close_epics).toHaveBeenCalledOnce()
	})
})

// Nothing irreversible has happened before a merge, so re-running the command is the whole recovery
// and a failure there still ends the run.
describe('run_wrapup — a run that merged nothing', () => {
	it('rejects when the completion notification fails', async () => {
		mocked_comment.mockRejectedValue(new Error(GATEWAY_ERROR))

		await expect(run_wrapup({ should_merge: false })).rejects.toThrow(GATEWAY_ERROR)
	})

	it('merges nothing', async () => {
		await run_wrapup({ should_merge: false })

		expect(vi.mocked(git_gh_command.pr_merge)).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#1592. The completion report on the Issue is the managed config-file report's
// second destination. What is pinned here is the **pass-through** — that this module hands the notes
// on rather than dropping them; both destinations end to end are
// `git-pr-followup-managed-report.test.ts`, which leaves the matcher real. Reaching only one of the
// two would leave the change invisible to whichever reader used the other.
// Written the way `managed_config_scope.format_hit` writes it — path, then the list that claimed it.
const REPORT_LINE = '.claude/skills/workflow-commands/backlogrun.md (AI_COPY_DIRECTORIES)'

function notes_passed(): ReadonlyArray<string> | undefined {
	return vi.mocked(git_notify.build_completion_comment_body).mock.calls[0]?.[0]?.notes
}

describe('run_wrapup — the managed config-file report', () => {
	it('hands the report to the completion comment body', async () => {
		await run_wrapup({ report_notes: [REPORT_LINE] })

		expect(notes_passed()).toEqual([REPORT_LINE])
	})

	it('hands over an empty report unchanged, so the comment gains no section', async () => {
		await run_wrapup({ report_notes: [] })

		expect(notes_passed()).toEqual([])
	})
})
