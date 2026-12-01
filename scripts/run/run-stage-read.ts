import { backlog_plan_comment } from '#scripts/backlog/backlog-plan-comment'
import { issue_state } from '#scripts/issue/issue-state'
import { issue_state_cli, type StateRead } from '#scripts/issue/issue-state-cli'
import { run_halfrun_resume } from './run-halfrun-resume'
import { run_open_pr } from './run-open-pr'
import { run_pr_return } from './run-pr-return'
import { run_prrun_resume, type PrrunToken } from './run-prrun-resume'
import { run_stage, type StageState } from './run-stage'
import type { StepEvidence } from './run-step'
import { run_step_evidence } from './run-step-evidence'

// The reading half of the stage ladder: the facts `run_stage.state_of` folds
// into one state, each read from where the stage that produced it left it — never from the
// conversation. A closed issue, the `run:planned` label and a plan comment come from GitHub — a fullrun
// lane's `issue:plan` posts the comment without the label, so a lane dispatched again after a yield
// starts at its recorded plan (joshuafolkken/kit#5700); a `halfrun` stop and a `prrun`
// stop come from the stop's own mark on the tree's hold (`run-halfrun-resume.ts`,
// `run-prrun-resume.ts`).

const CLOSED = 'CLOSED'

interface StageRead {
	state: StageState
	// The `prrun` stop's resume token, kept so the entry acts on it without reading the pull request
	// again; `undefined` when no `prrun` stop is recorded for the issue.
	prrun_token: PrrunToken | undefined
	// What returned an open pull request for a fix, printed under the stage line; absent otherwise.
	returned?: string
	// What the worktree shows of work past the implementation; absent when it shows none.
	evidence?: StepEvidence
}

type Progress = Omit<StageRead, 'prrun_token'>

// The text naming what returned the pull request. A read that fails (a gh or API error) answers
// `undefined` with a warning — the entry goes on to the gate, where `followup` still refuses a red merge.
async function read_returned(issue: string): Promise<string | undefined> {
	try {
		return run_pr_return.format(await run_pr_return.read(issue))
	} catch (error) {
		console.warn(`pr-returned check skipped, resuming at the gate: ${String(error)}`)

		return undefined
	}
}

// An open pull request returned for a fix resumes at implementation, any other at the gate.
async function read_open_pr(issue: string): Promise<Progress> {
	const returned = await read_returned(issue)

	return returned === undefined
		? { state: run_stage.PR_OPEN }
		: { state: run_stage.PR_RETURNED, returned }
}

function is_closed(read: StateRead): boolean {
	return read.kind === 'state' && read.state.state === CLOSED
}

// The two stops are one hold record, so at most one is present; the `prrun` one is asked only when the
// `halfrun` one is not, which spares its pull-request read.
async function read_stop(
	issue: string,
): Promise<{ is_halfrun_stopped: boolean; prrun_token: PrrunToken | undefined }> {
	if (await run_halfrun_resume.is_pending(issue)) {
		return { is_halfrun_stopped: true, prrun_token: undefined }
	}

	return { is_halfrun_stopped: false, prrun_token: await run_prrun_resume.resume_token(issue) }
}

// Planned by `run:planned` or a recorded plan comment — unless `plan:unverified` holds the plan as
// written from another repository's checkout, so the run plans again here (joshuafolkken/kit#7733).
function is_planned_read(issue_read: StateRead, plan: string | undefined): boolean {
	if (issue_state.is_plan_unverified(issue_read)) return false

	return issue_state.is_planned(issue_read) || plan !== undefined
}

// Only an issue with no recorded stop can have an unread pull request or a checked tree ahead of it.
async function read_progress(issue: string, state: StageState): Promise<Progress> {
	if (state !== run_stage.FRESH && state !== run_stage.PLANNED) return { state }

	const evidence = await run_step_evidence.read(issue)
	const progress = (await run_open_pr.is_pending(issue)) ? await read_open_pr(issue) : { state }

	return evidence === undefined ? progress : { ...progress, evidence }
}

// An unreadable issue reads as neither closed nor planned: the ordinary entry that follows reads it
// again and answers `unknown` for it.
async function read_stage(issue: string): Promise<StageRead> {
	const [issue_read, stop, plan] = await Promise.all([
		issue_state_cli.read_issue(issue),
		read_stop(issue),
		backlog_plan_comment.read_plan(Number(issue)),
	])
	const state = run_stage.state_of({
		is_closed: is_closed(issue_read),
		is_prrun_stopped: stop.prrun_token !== undefined,
		is_halfrun_stopped: stop.is_halfrun_stopped,
		is_planned: is_planned_read(issue_read, plan),
	})

	return { ...(await read_progress(issue, state)), prrun_token: stop.prrun_token }
}

const run_stage_read = { read_stage }

export type { StageRead }
export { run_stage_read }
