import { git_pr_checks_no_runs, type NoRunsError } from '#scripts/gh/git-pr-checks-no-runs'
import { git_branch } from '#scripts/git/git-branch'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { issue_cite } from '#scripts/issue/issue-cite'

// **A head GitHub started no `pull_request` run for gets one new head** (joshuafolkken/kit#9360). An
// empty commit is pushed rather than `main` merged in: `ship` merged `main` just before, and a merge
// could stop on a conflict in the middle of the wait. The commit message names the branch's Issue,
// which the commit-msg hook asks for on an Issue branch.
//
// The commit lands on the checked-out branch, so a wait on another branch (`followup --branch`) keeps
// the error. The replaced head is released: a read that still returns it while GitHub moves the pull
// request's head must not end the next wait on its spent grace.
function issue_citation(branch_name: string): string {
	const issue = git_branch.issue_from_branch(branch_name)

	return issue === undefined ? '' : ` ${issue_cite.plain_for('github', issue)}`
}

async function push_new_commit(error: NoRunsError, branch_name: string): Promise<void> {
	if ((await git_command.branch()) !== branch_name) throw error
	console.info(`⚠️ ${error.message}; pushing an empty commit to start CI on a new head`)
	const message = `Start CI on a head GitHub ran no pull_request run for${issue_citation(branch_name)}`

	await git_spawn.read(['commit', '--allow-empty', '-m', message])
	await git_command.push()
	git_pr_checks_no_runs.release_head(error.head_sha)
}

const followup_no_runs = { push_new_commit }

export { followup_no_runs }
