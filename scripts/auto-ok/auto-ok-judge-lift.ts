import { git_gh_command } from '#scripts/gh/git-gh-command'
import { git_gh_issue_edits } from '#scripts/gh/git-gh-issue-edits'
import { parse_json_array_or_undefined } from '#scripts/git/parse-json-array'
import { issue_auto_ok } from '#scripts/issue/issue-auto-ok'
import { has_label_name, RUN_MANUAL_LABEL } from '#scripts/issue/issue-labels'
import { session_cite } from '#scripts/issue/session-cite'
import { run_merge_prose } from '#scripts/run/merge/run-merge-prose'
import { z } from 'zod'

// **`josh auto-ok:judge --apply` lifts the `run:manual` a filing applied** once the body no longer
// holds the constraint section it was applied from (joshuafolkken/kit#9997), so handing such an
// Issue to backlogrun takes no hand `gh` write. **Every other `run:manual` stays**: the one
// `run:merge` parks with (only a person's work remains; its park comment tells it apart) and a typed
// or hand-added one (no body revision ever held the section).

const comment_schema = z.object({ body: z.string().nullish() })

interface ManualLift {
	labels: ReadonlyArray<string>
	is_lifted: boolean
	// Why `run:manual` stays, which refuses the apply.
	problem?: string
}

function section_problem(issue: string): string {
	return `the body still has \`${issue_auto_ok.constraint_heading()}\`; remove it with \`pnpm josh issue:body ${issue} --body-file <path>\`, then re-run`
}

async function is_parked_by_merge(issue: string): Promise<boolean | undefined> {
	const raw = await git_gh_command.issue_list_comments(issue)
	const comments =
		raw === undefined ? undefined : parse_json_array_or_undefined(raw, comment_schema)

	return comments?.some((comment) => run_merge_prose.is_manual_park(comment.body ?? ''))
}

async function park_stay(issue: string): Promise<string | undefined> {
	const is_parked = await is_parked_by_merge(issue)

	if (is_parked === undefined) return 'its comments could not be read'

	return is_parked
		? "`pnpm josh run:merge` parked it with only a person's work left; a person removes it"
		: undefined
}

// The filing's label is the one an earlier revision's constraint section explains; a typed or
// hand-added `run:manual` has no such revision and stays for a person.
async function provenance_stay(issue: string): Promise<string | undefined> {
	const revisions = await git_gh_issue_edits.body_revisions(issue)

	if (revisions === undefined) return 'its body history could not be read'

	return revisions.some((revision) => issue_auto_ok.has_constraint_section(revision))
		? undefined
		: `no revision of the body held \`${issue_auto_ok.constraint_heading()}\`, so a person applied it; a person removes it`
}

async function stay_of(issue: string, body: string): Promise<string | undefined> {
	if (issue_auto_ok.has_constraint_section(body)) return section_problem(issue)

	return (await park_stay(issue)) ?? (await provenance_stay(issue))
}

/** The labels the apply is judged by: `run:manual` dropped where the filing's reason for it is gone. */
async function lift_of(
	issue: string,
	labels: ReadonlyArray<string>,
	body: string,
): Promise<ManualLift> {
	if (!has_label_name(labels, RUN_MANUAL_LABEL)) return { labels, is_lifted: false }

	const stay = await stay_of(issue, body)

	if (stay !== undefined) {
		return { labels, is_lifted: false, problem: `\`${RUN_MANUAL_LABEL}\` stays: ${stay}` }
	}

	return { labels: labels.filter((label) => label !== RUN_MANUAL_LABEL), is_lifted: true }
}

/** Removes `run:manual`, answering the problem when the write fails. */
async function remove(issue: string): Promise<string | undefined> {
	try {
		await git_gh_command.issue_remove_label(issue, RUN_MANUAL_LABEL)
	} catch {
		return `could not remove \`${RUN_MANUAL_LABEL}\``
	}

	console.info(`${session_cite.issue(issue)}: lifted \`${RUN_MANUAL_LABEL}\``)

	return undefined
}

const auto_ok_judge_lift = { lift_of, remove }

export type { ManualLift }
export { auto_ok_judge_lift }
