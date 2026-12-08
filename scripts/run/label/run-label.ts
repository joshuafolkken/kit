import { git_followup_label } from '#scripts/followup/git-followup-label'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import type { LabelWrite } from '#scripts/gh/git-gh-issue-write'
import { IN_PROGRESS_LABEL, NEEDS_HUMAN_MERGE_LABEL } from '#scripts/issue/issue-labels'
import { session_cite } from '#scripts/issue/session-cite'
import { run_maintenance } from '#scripts/run/hold/run-maintenance'

// **The `in-progress` marker belongs to the commands that open and release a run**, so no manifest
// spells the label's calls and none can forget it: `run:entry` applies it the moment the tree is held
// and the budget allows the run, and `run:release` takes it back off.
//
// **Neither half ever fails the command it rides on.** The hold is the guard and the label only
// reports it, so a refused write is warned about by name — with the call that finishes it by hand —
// and the run's own verdict stands.

const MARK_RECOVERY = "gh api repos/{owner}/{repo}/issues/<N>/labels -f 'labels[]=in-progress'"
const UNMARK_RECOVERY = 'gh api -X DELETE repos/{owner}/{repo}/issues/<N>/labels/in-progress'
const PARK_RECOVERY = 'gh api -X DELETE repos/{owner}/{repo}/issues/<N>/labels/needs-human-merge'

function warn(action: string, issue: string, recovery: string, label = IN_PROGRESS_LABEL): void {
	console.warn(
		`⚠ could not ${action} \`${label}\` on ${session_cite.issue(issue)} — run by hand: ${recovery}`,
	)
}

// `issue_add_label` creates the label when the repository lacks it (`lane-dispatch.ts`), so no
// separate provisioning call is made here.
async function mark(issue: string): Promise<boolean> {
	const is_marked = await run_maintenance.label(issue)

	if (!is_marked) warn('apply', issue, MARK_RECOVERY)

	return is_marked
}

// The removal is `followup`'s own — read first, removed only when present, under the stored
// casing — so an issue that never carried the label is never written to. A failed removal queues the
// same detached retry a failed `mark` does (joshuafolkken/kit#9042), so a release whose write was
// refused still ends with the label off; `false` still reports the refusal to the caller.
async function unmark(issue: string): Promise<boolean> {
	try {
		await git_followup_label.strip_in_progress(issue)

		return true
	} catch {
		warn('remove', issue, UNMARK_RECOVERY)
		run_maintenance.unmark_retry(issue)

		return false
	}
}

// **A dispatch is the word that the issue runs again** (joshuafolkken/kit#7313): a pull request
// returned for a fix still carries the `needs-human-merge` park, which refuses the lane's review
// (`lane-parked.ts`), so the park comes off before `in-progress` goes on. The removal answers `true`
// for a label already off, and a refused one is warned about without holding the launch.
async function claim(issue: string): Promise<LabelWrite> {
	const is_cleared = await git_gh_command.issue_clear_label(issue, NEEDS_HUMAN_MERGE_LABEL)

	if (!is_cleared) warn('remove', issue, PARK_RECOVERY, NEEDS_HUMAN_MERGE_LABEL)

	return await git_gh_command.issue_apply_label(issue, IN_PROGRESS_LABEL)
}

const run_label = {
	claim,
	mark,
	unmark,
}

export { run_label }
