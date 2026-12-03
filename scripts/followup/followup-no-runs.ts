import type { NoRunsError } from '#scripts/gh/git-pr-checks-no-runs'
import { git_branch } from '#scripts/git/git-branch'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { issue_cite } from '#scripts/issue/issue-cite'

// **A head GitHub started no `pull_request` run for gets one new head** (joshuafolkken/kit#9360). An
// empty commit is pushed rather than `main` merged in: `ship` merged `main` just before, and a merge
// could stop on a conflict in the middle of the wait. The commit message names the branch's Issue,
// which the commit-msg hook asks for on an Issue branch.
async function issue_citation(): Promise<string> {
	const issue = git_branch.issue_from_branch(await git_command.branch())

	return issue === undefined ? '' : ` ${issue_cite.plain_for('github', issue)}`
}

async function push_new_commit(error: NoRunsError): Promise<void> {
	console.info(`⚠️ ${error.message}; pushing an empty commit to start CI on a new head`)
	const message = `Start CI on a head GitHub ran no pull_request run for${await issue_citation()}`

	await git_spawn.read(['commit', '--allow-empty', '-m', message])
	await git_command.push()
}

const followup_no_runs = { push_new_commit }

export { followup_no_runs }
