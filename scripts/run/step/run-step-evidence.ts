import { parked_label_of } from '#scripts/issue/issue-labels'
import { error_text } from '#scripts/lib/error-message'
import { run_resume_reads, type ResumeReads } from './run-resume-reads'
import { run_step, type StepEvidence } from './run-step'

// What a stopped run shows of work past the implementation (joshuafolkken/kit#9267), read as one value
// (joshuafolkken/kit#9290). The records are read by `run-resume-reads.ts`, each at most once; where two
// of them disagree, the rule below says which one answers.
//
// **Only evidence that matches the current tree decides.** A ledger row, a ship result or an event is
// keyed by the issue alone, so an earlier lane's record would answer for a tree it never saw.
//
// - The ship's own result answers whether a ship is running: it reads `running` only while its process
//   lives, so the hold, which a ship does not always mark, is not asked.
// - The final-round mark answers whether a whole-change round is owed, over the round's brief stamps.
// - A park label answers why the run waits; the final round's state stays as it was.
// - An issue-keyed ledger row or round record counts only beside a reviewed tree standing here.
// - A recorded stop or a closed issue settles the stage: no evidence and no pull request are read.

type PullRequestState = 'none' | 'open' | { returned: string }
type OwnerState = 'live' | 'gone'
type ReviewState = 'owed' | 'spent' | 'open'
type WaitReason = 'park' | 'ship' | undefined

interface ResumeState {
	evidence: StepEvidence | undefined
	pull_request: PullRequestState
	owner: OwnerState
	review: ReviewState
	wait: WaitReason
}

// `is_settled`: the issue's stage is past the reads (a recorded stop or a closed issue).
interface StateInput {
	is_settled: boolean
	labels: ReadonlyArray<string>
	hold_target?: string | undefined
}

// A pull request returned for a fix is back at implementation, whatever its tree passed before.
async function is_returned(reads: ResumeReads): Promise<boolean> {
	if (!(await reads.is_pr_open())) return false

	return (await reads.returned()) !== undefined
}

// A review can stop on a finding beside a green gate, so an unanswered one still has its fix to make.
async function is_fix_due(reads: ResumeReads): Promise<boolean> {
	if (await reads.has_unanswered()) return true

	return await is_returned(reads)
}

async function is_checked(reads: ResumeReads): Promise<boolean> {
	if (!(await reads.is_own_branch())) return false
	if (!(await reads.is_gated()) && !(await reads.is_reviewed())) return false

	return !(await is_fix_due(reads))
}

async function read_evidence(reads: ResumeReads): Promise<StepEvidence | undefined> {
	if (reads.is_other_ship_running()) return run_step.WAIT

	return (await is_checked(reads)) ? run_step.GATE : undefined
}

// A read that fails is no evidence: the run then stays where the issue's own state puts it.
async function evidence_of(reads: ResumeReads): Promise<StepEvidence | undefined> {
	try {
		return await read_evidence(reads)
	} catch (error) {
		error_text.trace_swallowed('run_step_evidence.read', error)

		return undefined
	}
}

// A returned-for-fix read that fails answers `open` with a warning — the entry goes on to the gate,
// where `followup` still refuses a red merge.
async function returned_of(reads: ResumeReads): Promise<PullRequestState> {
	try {
		const returned = await reads.returned()

		return returned === undefined ? 'open' : { returned }
	} catch (error) {
		console.warn(`pr-returned check skipped, resuming at the gate: ${String(error)}`)

		return 'open'
	}
}

async function pull_request_of(reads: ResumeReads): Promise<PullRequestState> {
	if (!(await reads.is_pr_open())) return 'none'

	return await returned_of(reads)
}

async function owner_of(reads: ResumeReads): Promise<OwnerState> {
	return (await reads.is_owner_gone()) ? 'gone' : 'live'
}

function review_of(reads: ResumeReads): ReviewState {
	return reads.final_round() ?? 'open'
}

// The label that parks the run, if any.
function park_of(labels: ReadonlyArray<string>): string | undefined {
	return parked_label_of(labels)
}

function wait_of(labels: ReadonlyArray<string>, evidence: StepEvidence | undefined): WaitReason {
	if (park_of(labels) !== undefined) return 'park'

	return evidence === run_step.WAIT ? 'ship' : undefined
}

async function resolve(reads: ResumeReads, input: StateInput): Promise<ResumeState> {
	const evidence = input.is_settled ? undefined : await evidence_of(reads)
	const pull_request = input.is_settled ? 'none' : await pull_request_of(reads)

	return {
		evidence,
		pull_request,
		owner: await owner_of(reads),
		review: review_of(reads),
		wait: wait_of(input.labels, evidence),
	}
}

async function read_state(issue: string, input: StateInput): Promise<ResumeState> {
	const reads = run_resume_reads.create({ issue, hold_target: input.hold_target })

	return await resolve(reads, input)
}

async function read(issue: string): Promise<StepEvidence | undefined> {
	return await evidence_of(run_resume_reads.create({ issue }))
}

async function read_owner(issue: string, hold_target: string | undefined): Promise<OwnerState> {
	return await owner_of(run_resume_reads.create({ issue, hold_target }))
}

function read_review(issue: string): ReviewState {
	return review_of(run_resume_reads.create({ issue }))
}

const run_step_evidence = { read, read_state, read_owner, read_review, park_of, resolve }

export type { PullRequestState, ResumeState, StateInput }
export { run_step_evidence }
