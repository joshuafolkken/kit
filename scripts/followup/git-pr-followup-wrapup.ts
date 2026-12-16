import { epic_close } from '#scripts/epic/epic-close'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import type { PrStateSnapshot } from '#scripts/gh/git-pr-checks'
import { git_pr_merge_checked, type WaitForGreen } from '#scripts/gh/git-pr-merge-checked'
import { issue_body_or_comment } from '#scripts/issue/issue-body-or-comment'
import { IN_PROGRESS_LABEL, NEEDS_HUMAN_MERGE_LABEL } from '#scripts/issue/issue-labels'
import { issue_watch_gate } from '#scripts/issue/issue-watch-gate'
import { settled_together } from '#scripts/lib/settled-together'
import { git_notify, type GitNotifyConfig } from '#scripts/notify/git-notify'
import { git_followup_cleanup } from './git-followup-cleanup'
import { git_followup_issue_close } from './git-followup-issue-close'
import { git_followup_label } from './git-followup-label'
import { git_followup_stages, type StageLog } from './git-followup-stages'

const { STAGE, lap } = git_followup_stages

// **Both destinations, because the step writes to whichever the notify target names.** A hint that
// only covered the issue would send the reader to the wrong place after a `--notify-target pr` run
// failed, which is the same defect as naming a command that cannot do the step at all.
const COMPLETION_COMMENT_RECOVERY =
	'post the completion report by hand — `gh pr comment <branch>` for the pull request, ' +
	'`gh api repos/{owner}/{repo}/issues/<N>/comments` for the issue'

// This step **has** a command that finishes it by hand, so it names one — unlike the epic
// auto-close, whose absence of one is stated rather than papered over.
const LABEL_DELETE_PATH = 'gh api -X DELETE repos/{owner}/{repo}/issues/<N>/labels/'
const IN_PROGRESS_RECOVERY = LABEL_DELETE_PATH + IN_PROGRESS_LABEL
const NEEDS_HUMAN_MERGE_RECOVERY = LABEL_DELETE_PATH + NEEDS_HUMAN_MERGE_LABEL

// Everything from the merge gate opening onwards. Split out of `git-pr-followup.ts` because that file
// had eight code lines of headroom left, and cut here because this is where the run stops being able
// to fail safely: past the merge, the branch is gone and re-running the command is not a recovery.
interface WrapupInput {
	branch_name: string
	issue_number: string | undefined
	// The number the pull request body's `closes #N` names — the only issue the merge claimed to
	// close, so the only one the merged-issue close may write to.
	closes_number: string | undefined
	notify_config: GitNotifyConfig | undefined
	pr_url: string | undefined
	should_merge: boolean
	// The managed config-file report and the check report (`followup-check-report.ts`), which reach
	// the completion report on the Issue as well as the completion notification, after the
	// `--notify-message` text. Empty on a run with nothing to report, and an empty one adds no line.
	report_notes: ReadonlyArray<string>
	// A pull request merged before this run is not merged again, and a tail whose completion report is
	// already on the issue does not post it twice (`git-followup-merged.ts`).
	is_merged?: boolean | undefined
	is_completion_recorded?: boolean | undefined
	// The snapshot the merge gate passed, whose head the merge names, and the wait to go back to when
	// that head moved before the merge (`git-pr-merge-checked.ts`, #4036).
	checked?: PrStateSnapshot | undefined
	wait_for_green: WaitForGreen
	before_merge?: ((head?: string) => Promise<void>) | undefined
	// The completion Telegram, its body already read, sent beside the merge.
	send_completion: () => Promise<void>
}

function build_notify_body(input: {
	notify_config: GitNotifyConfig
	issue_number: string | undefined
	pr_url: string | undefined
	report_notes: ReadonlyArray<string>
}): string {
	return git_notify.build_completion_comment_body({
		message: input.notify_config.message,
		issue_number: input.issue_number,
		pr_url: input.pr_url,
		mentions: input.notify_config.mentions,
		notes: input.report_notes,
	})
}

async function post_notify_issue(input: {
	issue_number: string | undefined
	body: string
}): Promise<void> {
	if (input.issue_number === undefined) {
		throw new Error('Issue number is required for issue notification.')
	}

	await issue_body_or_comment.post(input.issue_number, input.body)
}

function should_notify_pr(target: GitNotifyConfig['target']): boolean {
	return target === 'pr' || target === 'both'
}

function should_notify_issue(target: GitNotifyConfig['target']): boolean {
	return target === 'issue' || target === 'both'
}

async function post_completion_notification(input: {
	branch_name: string
	issue_number: string | undefined
	notify_config: GitNotifyConfig | undefined
	pr_url: string | undefined
	report_notes: ReadonlyArray<string>
}): Promise<void> {
	if (input.notify_config === undefined) return

	const body = build_notify_body({
		notify_config: input.notify_config,
		issue_number: input.issue_number,
		pr_url: input.pr_url,
		report_notes: input.report_notes,
	})
	const { target } = input.notify_config

	if (should_notify_pr(target)) {
		await git_gh_command.pr_comment(input.branch_name, body)
	}

	if (should_notify_issue(target)) {
		await post_notify_issue({ issue_number: input.issue_number, body })
	}
}

// **Guarded only once the merge has landed** — the rule and its reason are
// `git-followup-cleanup.ts`, so this module and the run's tail cannot disagree about it. After the
// merge, a step that throws is reported and the ones after it still run, rather than taking the epic
// close and the working-tree hold release down with it.
async function notify_step(input: WrapupInput): Promise<void> {
	if (input.is_completion_recorded === true) return

	await git_followup_cleanup.run_guarded_step(input.should_merge, {
		label: 'The completion comment',
		recovery: COMPLETION_COMMENT_RECOVERY,
		run: async () => {
			await post_completion_notification({
				branch_name: input.branch_name,
				issue_number: input.issue_number,
				notify_config: input.notify_config,
				pr_url: input.pr_url,
				report_notes: input.report_notes,
			})
		},
	})
}

// No `recovery`: the auto-close has no command of its own, and naming `epic:audit` — which only
// reports contradictions — would send the reader somewhere that closes nothing. The epic's own task
// list is what says which children are done.
async function epic_close_step(input: WrapupInput): Promise<void> {
	await git_followup_cleanup.run_guarded_step(input.should_merge, {
		label: 'The epic auto-close',
		recovery: undefined,
		run: async () => {
			await epic_close.close_completed_epics({
				issue_number: input.issue_number,
				is_merged: input.should_merge,
			})
		},
	})
}

// **The run's own mark, taken off at the end of the run that wrote it**.
// `in-progress` is added by every entry point before it implements, and nothing took it off on the
// ordinary ending: the pull request merged, the issue closed, and the mark stayed. Removed here
// rather than by the workflow procedure because this is the one step that knows the merge landed.
//
// **A merged run only.** Without `should_merge` the issue is still open and a run may still be
// holding it, so taking the mark off would say the opposite of what is true — and the step is not
// issued at all there, rather than issued and self-skipping. The guard flag is `input.should_merge`
// like both siblings', so the early return above stays the *only* thing deciding whether the step
// runs: read as redundant and deleted, a hardcoded `true` would turn the step on for a `--no-merge`
// run instead of leaving it off.
async function in_progress_step(input: WrapupInput): Promise<void> {
	if (!input.should_merge) return

	await git_followup_cleanup.run_guarded_step(input.should_merge, {
		label: 'The `in-progress` label removal',
		recovery: IN_PROGRESS_RECOVERY,
		run: async () => {
			await git_followup_label.strip_in_progress(input.issue_number)
		},
	})
}

// **The human-merge wait, taken off once the merge it waited on has landed.** `followup` stopped at
// "Human merge required" and labelled the issue; the person merged on GitHub and re-ran `followup`,
// which reaches this tail as an already-merged run (`git-followup-merged.ts`). Merged-only, like the
// `in-progress` removal, and for the same reason: before the merge the wait is still true.
async function needs_human_merge_step(input: WrapupInput): Promise<void> {
	if (!input.should_merge) return

	await git_followup_cleanup.run_guarded_step(input.should_merge, {
		label: `The \`${NEEDS_HUMAN_MERGE_LABEL}\` label removal`,
		recovery: NEEDS_HUMAN_MERGE_RECOVERY,
		run: async () => {
			await git_followup_label.strip_needs_human_merge(input.issue_number)
		},
	})
}

// **The merged issue's close, confirmed rather than assumed**: GitHub stopped
// applying `closes #N` on some merges, and nothing noticed. The epic auto-close does not wait on it —
// it already excludes the merged issue from its reads — so it runs beside the other steps. It acts on
// the body's `closes #N` rather than the run's issue number: a pull request that closes nothing, or
// another issue, never closes the one the invocation named.
async function issue_close_step(input: WrapupInput): Promise<void> {
	if (!input.should_merge) return

	await git_followup_cleanup.run_guarded_step(input.should_merge, {
		label: 'The merged issue close',
		recovery: git_followup_issue_close.CLOSE_RECOVERY,
		run: async () => {
			await git_followup_issue_close.ensure_issue_closed({
				issue_number: input.closes_number,
				pr_url: input.pr_url,
			})
		},
	})
}

// **The steps after the merge are issued together**. The completion
// comment writes to the issue or the pull request, the auto-close reads the open epics, the label
// removal reads and writes the issue's labels, and the merged-issue close reads and may close the
// issue; none needs another's answer, and measured
// serially the first two were 1.9 s and 3.1 s of `followup`'s own clock. Past the merge none can
// reject another — `run_guarded_step` reports the failure and answers instead — so they settle
// independently and the stage costs the longest of them rather than their sum.
//
// **A run that merged nothing keeps them in sequence, because there is nothing to overlap.**
// `close_completed_epics` returns immediately without `is_merged`, and the label removal is not
// issued on that path at all — so the serial branch is one real step and a no-op beside it. There
// the guard is off, so a failure still ends the run and re-running the command is the whole recovery
// (`git-followup-cleanup.ts`), which is easier to read as one sequence than as a settled set.
//
// **What the overlap costs, stated rather than glossed**: mutating requests now go out at once
// against one repository — a comment write, an auto-close that comments on and closes epics, a label
// delete, and the merged issue's close when GitHub did not apply it — which is what GitHub's
// secondary rate limit guidance is about. Past the merge all of them are guarded, so the worst case is a cleanup reported as unfinished rather than a failed
// run, and this is a handful of requests rather than a fan-out. **Their console output can
// interleave too**: the guard's warning and its recovery line are printed as they happen, so an
// auto-close progress line can land between them. The recovery line names its own command and stands
// on its own, so it is still readable out of order — and the alternative, buffering one step's
// output until the others settle, would hold back a warning about work that has already failed.
async function run_tail_steps(input: WrapupInput): Promise<void> {
	if (!input.should_merge) {
		await notify_step(input)
		await epic_close_step(input)

		return
	}

	await Promise.all([
		notify_step(input),
		epic_close_step(input),
		in_progress_step(input),
		needs_human_merge_step(input),
		issue_close_step(input),
	])
}

// The last look at the issue before the merge: the CI poll checked it on every iteration, but a
// person's update can land between that poll and this step, and only the seconds after this read are
// left unwatched.
async function merge_step(input: WrapupInput): Promise<void> {
	await issue_watch_gate.assert_read_here()
	await git_pr_merge_checked.merge_checked(input)
}

// **The completion Telegram goes out beside the merge** (#5080): neither reads what the other writes,
// and in sequence the send was about four seconds in front of every merge. The send is tolerant, so
// its failure still never stops the merge; both settle before a merge failure is thrown, so a refused
// merge does not cut a send in flight. Answers the stage the interval was.
async function send_beside_merge(input: WrapupInput): Promise<string> {
	if (!input.should_merge || input.is_merged === true) {
		await input.send_completion()

		return STAGE.telegram
	}

	await input.before_merge?.(input.checked?.head_sha)
	await settled_together(input.send_completion(), merge_step(input))

	return STAGE.telegram_and_merge
}

async function run_wrapup(input: WrapupInput, log: StageLog): Promise<void> {
	lap(log, await send_beside_merge(input))
	await run_tail_steps(input)

	lap(log, STAGE.completion_and_epic_close)
}

const git_pr_followup_wrapup = {
	run_wrapup,
}

export {
	git_pr_followup_wrapup,
	post_notify_issue,
	post_completion_notification,
	build_notify_body,
}
export type { WrapupInput }
