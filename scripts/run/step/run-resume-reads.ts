import { gate_skip } from '#scripts/gate/gate-skip'
import { gate_tree } from '#scripts/gate/gate-tree'
import { git_branch } from '#scripts/git/git-branch'
import { git_command } from '#scripts/git/git-command'
import { git_common_directory } from '#scripts/git/git-common-directory'
import { lane_await } from '#scripts/lane/lane-await'
import { review_final_round, type FinalRoundState } from '#scripts/review/review-final-round'
import { review_record } from '#scripts/review/review-record'
import { review_reviewed_tree } from '#scripts/review/review-reviewed-tree'
import { review_round_one_closure } from '#scripts/review/review-round-one-closure'
import { run_open_pr } from '#scripts/run/entry/run-open-pr'
import { run_pr_return } from '#scripts/run/entry/run-pr-return'
import { run_hold_owner } from '#scripts/run/hold/run-hold-owner'
import { PROCESS_NONE } from '#scripts/run/liveness/run-liveness'
import { run_ship_detach } from '#scripts/run/ship/run-ship-detach'

// The records a stopped run's resume weighs (joshuafolkken/kit#9290), read only when a rule in
// `run-step-evidence.ts` asks and **each at most once per reading**: a pull request the stage asks about
// and the checked tree asks about again is read from GitHub once. The rules are not here.

interface ResumeReads {
	is_other_ship_running: () => boolean
	is_own_branch: () => Promise<boolean>
	is_gated: () => Promise<boolean>
	is_reviewed: () => Promise<boolean>
	has_unanswered: () => Promise<boolean>
	is_pr_open: () => Promise<boolean>
	// The text naming what returned the open pull request; it rejects where GitHub could not be read.
	returned: () => Promise<string | undefined>
	is_owner_gone: () => Promise<boolean>
	final_round: () => FinalRoundState | undefined
}

// Where the run's hold is, for the owner's liveness; absent where no hold is asked about.
interface ReadsInput {
	issue: string
	hold_target?: string | undefined
}

function memo<T>(read: () => T): () => T {
	const known: Array<T> = []

	return function memoized(): T {
		if (known.length === 0) known.push(read())

		return known[0] as T
	}
}

// A ship's own result reads `running` only while its process lives (`run-ship-detach.ts`), and a
// process the ship started inherits its launch id — asked to wait for the ship, each would wait for
// the other.
function is_other_ship_running(issue: string): boolean {
	const repository = git_common_directory.repository(process.cwd())
	const record =
		repository === undefined ? undefined : run_ship_detach.read_result(repository, issue)

	if (record?.result !== 'running') return false

	return record.launch_id !== process.env[run_ship_detach.LAUNCH_ID_KEY]
}

async function is_own_branch(issue: string): Promise<boolean> {
	return git_branch.issue_from_branch(await git_command.branch()) === Number(issue)
}

async function is_gated(): Promise<boolean> {
	const tree = await gate_tree.read_gate_tree()

	return gate_skip.reusable_green_gate(tree.files, tree.base) !== undefined
}

// The local read goes first: the record read can reach GitHub.
async function is_reviewed(issue: string): Promise<boolean> {
	const { movement } = await review_reviewed_tree.standing_here()

	if (movement === review_reviewed_tree.MOVEMENT.UNSETTLED) return false

	const { status } = await review_record.check(Number(issue))

	return status === 'ok'
}

// The hold and the process table must both confirm it; anything unread leaves the owner live.
async function is_owner_gone(issue: string, hold_target: string | undefined): Promise<boolean> {
	if (hold_target === undefined || !run_hold_owner.is_abandoned(hold_target, issue)) return false

	return (await lane_await.other_process_trace(issue)) === PROCESS_NONE
}

function create({ issue, hold_target }: ReadsInput): ResumeReads {
	return {
		is_other_ship_running: memo(() => is_other_ship_running(issue)),
		is_own_branch: memo(async () => await is_own_branch(issue)),
		is_gated: memo(is_gated),
		is_reviewed: memo(async () => await is_reviewed(issue)),
		has_unanswered: memo(async () => await review_round_one_closure.has_unanswered(Number(issue))),
		is_pr_open: memo(async () => await run_open_pr.is_pending(issue)),
		returned: memo(async () => run_pr_return.format(await run_pr_return.read(issue))),
		is_owner_gone: memo(async () => await is_owner_gone(issue, hold_target)),
		final_round: memo(() => review_final_round.read(Number(issue))),
	}
}

const run_resume_reads = { create }

export type { ReadsInput, ResumeReads }
export { run_resume_reads }
