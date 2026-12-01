import { gate_skip } from '#scripts/gate/gate-skip'
import { gate_tree } from '#scripts/gate/gate-tree'
import { git_branch } from '#scripts/git/git-branch'
import { git_command } from '#scripts/git/git-command'
import { git_common_directory } from '#scripts/git/git-common-directory'
import { error_text } from '#scripts/lib/error-message'
import { review_record } from '#scripts/review/review-record'
import { review_reviewed_tree } from '#scripts/review/review-reviewed-tree'
import { review_round_one_closure } from '#scripts/review/review-round-one-closure'
import { run_ship_detach } from '#scripts/run/ship/run-ship-detach'
import { run_open_pr } from './run-open-pr'
import { run_pr_return } from './run-pr-return'
import { run_step, type StepEvidence } from './run-step'

// What this worktree shows of work past the implementation (joshuafolkken/kit#9267). A run whose cut
// record is spent or gone still has its checked tree, and without this read it is told to implement again.
//
// **Only evidence that matches the current tree decides.** A ledger row, a ship result or an event is
// keyed by the issue alone, so an earlier lane's record would answer for a tree it never saw.

// A process the ship started inherits its launch id, and telling that process to wait for the ship
// would have each wait for the other.
function is_other_ship_running(issue: string): boolean {
	const repository = git_common_directory.repository(process.cwd())
	const record =
		repository === undefined ? undefined : run_ship_detach.read_result(repository, issue)

	if (record?.result !== 'running') return false

	return record.launch_id !== process.env[run_ship_detach.LAUNCH_ID_KEY]
}

async function is_gated_here(): Promise<boolean> {
	const tree = await gate_tree.read_gate_tree()

	return gate_skip.reusable_green_gate(tree.files, tree.base) !== undefined
}

// The recorded round is keyed by the issue, so it counts only beside a reviewed tree this one still
// stands on. The local read goes first: the record read can reach GitHub.
async function is_reviewed_here(issue: string): Promise<boolean> {
	const { movement } = await review_reviewed_tree.standing_here()

	if (movement === review_reviewed_tree.MOVEMENT.UNSETTLED) return false

	const { status } = await review_record.check(Number(issue))

	return status === 'ok'
}

// A pull request returned for a fix is back at implementation, whatever its tree passed before.
async function is_returned(issue: string): Promise<boolean> {
	if (!(await run_open_pr.is_pending(issue))) return false

	return run_pr_return.format(await run_pr_return.read(issue)) !== undefined
}

// A review can stop on a finding beside a green gate, so an unanswered one still has its fix to make.
async function is_fix_due(issue: string): Promise<boolean> {
	if (await review_round_one_closure.has_unanswered(Number(issue))) return true

	return await is_returned(issue)
}

async function is_checked(issue: string): Promise<boolean> {
	const branch = await git_command.branch()

	if (git_branch.issue_from_branch(branch) !== Number(issue)) return false
	if (!(await is_gated_here()) && !(await is_reviewed_here(issue))) return false

	return !(await is_fix_due(issue))
}

async function read_evidence(issue: string): Promise<StepEvidence | undefined> {
	if (is_other_ship_running(issue)) return run_step.WAIT

	return (await is_checked(issue)) ? run_step.GATE : undefined
}

// A read that fails is no evidence: the run then stays where the issue's own state puts it.
async function read(issue: string): Promise<StepEvidence | undefined> {
	try {
		return await read_evidence(issue)
	} catch (error) {
		error_text.trace_swallowed('run_step_evidence.read', error)

		return undefined
	}
}

const run_step_evidence = { read }

export { run_step_evidence }
