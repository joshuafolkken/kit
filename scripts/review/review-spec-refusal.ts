import { git_branch } from '#scripts/git/git-branch'
import { git_command } from '#scripts/git/git-command'
import { issue_watch_gate } from '#scripts/issue/issue-watch-gate'
import { review_attest } from './review-attest'
import { review_final_round } from './review-final-round'

// Which issue-update refusal applies to a review (joshuafolkken/kit#9267). A reused round 1 stays
// stale until the owed whole-change round 2 is briefed, and an interaction review due in between would
// be refused for good. Only an update the run has not read refuses it there.

async function is_final_round_owed(): Promise<boolean> {
	const issue = git_branch.issue_from_branch(await git_command.branch())

	return issue !== undefined && review_final_round.is_owed(issue)
}

async function interaction_refusal(): Promise<string | undefined> {
	if (!(await is_final_round_owed())) return await issue_watch_gate.review_refusal_here()

	return await issue_watch_gate.unread_refusal(await git_command.repository_root())
}

// A code brief drops the interaction slot, so round 2's own attest keeps the full refusal: an update
// taken in after its brief must not spend the round.
async function attest_refusal(): Promise<string | undefined> {
	const root = await git_command.repository_root()
	const pointer = review_attest.read_pointer(root, review_attest.REVIEW_SLOT.INTERACTION)

	if (pointer === undefined) return await issue_watch_gate.review_refusal_here()

	return await interaction_refusal()
}

const review_spec_refusal = { attest_refusal, interaction_refusal }

export { review_spec_refusal }
