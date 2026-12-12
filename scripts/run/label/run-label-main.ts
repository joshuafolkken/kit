import { git_followup_label } from '#scripts/followup/git-followup-label'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { IN_PROGRESS_LABEL } from '#scripts/issue/issue-labels'
import { session_cite } from '#scripts/issue/session-cite'
import { cli_entry } from '#scripts/lib/cli-entry'
import { run_hold } from '#scripts/run/hold/run-hold'

const FAILURE = 1

async function is_held(issue: string): Promise<boolean> {
	const target = await run_hold.worktree_directory()
	if (target === undefined) return false
	const read = run_hold.read_hold(run_hold.hold_path(target))

	return read.kind === 'held' && run_hold.is_own_hold(read.hold, issue)
}

async function remove_if_ended(issue: string, is_retry: boolean): Promise<void> {
	if (!is_retry || (await is_held(issue))) return

	await git_gh_command.issue_remove_label(issue, IN_PROGRESS_LABEL)
}

async function apply(issue: string, is_retry: boolean): Promise<number> {
	const is_applied = await git_gh_command.issue_add_label(issue, IN_PROGRESS_LABEL)

	await remove_if_ended(issue, is_retry)

	console.info(`run label: ${session_cite.issue(issue)} ${is_applied ? 'applied' : 'failed'}`)

	return is_applied ? 0 : FAILURE
}

async function mark(issue: string, is_retry: boolean): Promise<number> {
	if (is_retry && !(await is_held(issue))) return 0

	return await apply(issue, is_retry)
}

// The release's own removal, retried detached when its write failed (joshuafolkken/kit#9042): a run
// of the issue that holds this tree again by then keeps its label.
async function unmark(issue: string): Promise<number> {
	if (await is_held(issue)) return 0

	try {
		await git_followup_label.strip_in_progress(issue)
		console.info(`run label: ${session_cite.issue(issue)} removed`)

		return 0
	} catch {
		console.info(`run label: ${session_cite.issue(issue)} removal failed`)

		return FAILURE
	}
}

async function run(args: ReadonlyArray<string>): Promise<number> {
	const [issue = '', retry] = args
	if (!/^\d+$/u.test(issue)) throw new Error('A numeric issue is required')
	if (retry === '--unmark') return await unmark(issue)

	return await mark(issue, retry === '--retry')
}

function set_exit_code(code: number): void {
	process.exitCode = code
}

async function main(): Promise<void> {
	set_exit_code(await run(cli_entry.command_arguments()))
}

const run_label_main = { run }

if (cli_entry.is_main(import.meta.url)) await main()

export { run_label_main }
