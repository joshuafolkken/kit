import { cost_cli } from '#scripts/cost-runtime/cost-cli'
import { cost_verdict } from '#scripts/cost-runtime/cost-verdict'
import { stamp_file } from '#scripts/josh/stamp-file'
import { error_text } from '#scripts/lib/error-message'
import { run_repair_attempt } from '#scripts/run/add/run-repair-attempt'
import { run_event_resume } from '#scripts/run/event/run-event-resume'
import { run_event_stream } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_hold } from '#scripts/run/hold/run-hold'
import { run_hold_owner } from '#scripts/run/hold/run-hold-owner'
import { run_cut, type RunCut } from './run-cut'
import { run_cut_report } from './run-cut-report'
import { run_cut_review } from './run-cut-review'
import { run_cut_successor } from './run-cut-successor'

// `josh run:cut --resume <N>` — a fresh process asking whether it resumes a cut: it verifies the tree
// against the record and adopts it, answering which phase it resumes into. Taking a cut is
// `run-cut-cli.ts`'s.

const {
	FRESH_VERDICT,
	HANDED_OFF_VERDICT,
	INCOMPLETE_VERDICT,
	RESUME_IMPL_VERDICT,
	RESUME_VERDICT,
	SUCCESS_EXIT_CODE,
	not_held_resume_note,
	report,
	report_busy,
	report_handed_off,
	report_incomplete,
	report_over,
	report_stale,
	report_unreadable,
} = run_cut_report

// **The adoption is the resume-uniqueness guarantee**: it removes and creates exclusively, so of two
// racing resumes only one wins the create and the loser is answered `busy`.
// An implementation cut resumes back into implementation; a pre-gate one into the gate. The resuming
// child is told which by the verdict rather than reconstructing it from the record.
function resume_verdict_for(cut_record: RunCut): string {
	return run_cut.resumes_into_implementation(cut_record.phase)
		? RESUME_IMPL_VERDICT
		: RESUME_VERDICT
}

// **An implementation resume removes the record; a pre-gate one marks it handed off**.
// The cuts have different multiplicities sharing one record: the pre-gate cut fires once per lane, so
// its record must survive to answer a second resume `handed-off`; the implementation cut is guarded by the run's
// event stream rather than the cut record, so its record is cleared on resume — a lingering record
// would keep the pre-gate guard, which reads `carried_cut_sync`, silent for the rest of the run. A double
// cut stays impossible either way: `begin_cut`'s exclusive create is what prevents it.
function take_over(target: string, cut_record: RunCut): RunCut | undefined {
	if (!run_cut.resumes_into_implementation(cut_record.phase)) {
		return run_cut.adopt_cut(target, cut_record)
	}

	run_cut.end_cut(target)

	return cut_record
}

// **Every adopted cut appends a `resume` event**. An implementation resume clears the record the `cut`
// event stood for, so the stream is what moves `run:step` back to implementation; a pre-gate resume's
// text marks it `(gate)`, which `run:step` reads past (`run-event-resume.ts`). Both start
// `lane:stats`'s `resume → progress`. Best-effort, as the cut's own append is.
async function emit_resume_event(issue: string, verdict: string): Promise<void> {
	const text =
		verdict === RESUME_IMPL_VERDICT
			? run_event_resume.resume_text(issue)
			: run_event_resume.gate_resume_text(issue)

	await run_event_stream_emit.emit(run_event_stream.EVENT_KIND.RESUME, text)
}

// The hold follows the adoption. A failed write puts the declared cut back, so the resume can be asked
// again, and is reported as a failure.
function take_hold(target: string, cut_record: RunCut, hold_target: string): boolean {
	try {
		run_hold_owner.transfer(hold_target, cut_record)

		return true
	} catch (error) {
		stamp_file.replace_stamp(target, cut_record)
		console.error(
			`run:cut --resume: the hold was not handed over — ${error_text.message_of(error)}`,
		)

		return false
	}
}

async function hold_target_here(): Promise<string | undefined> {
	const directory = await run_cut.worktree_directory()

	return directory === undefined ? undefined : run_hold.hold_path(directory)
}

async function announce(cut_record: RunCut): Promise<number> {
	const verdict = resume_verdict_for(cut_record)

	await run_cut_review.announce_resume(cut_record, verdict === RESUME_IMPL_VERDICT)
	await emit_resume_event(cut_record.issue, verdict)

	return report(verdict, SUCCESS_EXIT_CODE)
}

// The refusal is asked before the cut is spent, so a hold another run owns leaves both records alone.
async function adopt(target: string, cut_record: RunCut): Promise<number> {
	const hold_target = await hold_target_here()
	if (hold_target === undefined) return report_stale(cut_record)

	const refusal = run_hold_owner.refusal(hold_target, cut_record)

	if (refusal !== undefined) {
		console.error(refusal)

		return report_stale(cut_record)
	}

	if (take_over(target, cut_record) === undefined) return report_busy(cut_record)
	if (!take_hold(target, cut_record, hold_target)) return report_stale(cut_record)

	return await announce(cut_record)
}

// A relaunched lane child and a fresh session both measure `under`, so only the session that took an
// implementation cut resumes over the threshold; unmeasurable is not refused.
function is_over_threshold_resume(cut_record: RunCut): boolean {
	if (!run_cut.resumes_into_implementation(cut_record.phase)) return false

	return cost_cli.session_verdict() === cost_verdict.OVER_VERDICT
}

// A tree without a hold is stale for that alone, so the refusal names the hold and how to take it back
// (joshuafolkken/kit#9622): the uncommitted work is still here to continue once the record is cleared.
function report_stale_tree(cut_record: RunCut, is_held: boolean): number {
	if (!is_held) console.error(not_held_resume_note(cut_record.issue))

	return report_stale(cut_record)
}

async function verify_and_adopt(
	target: string,
	cut_record: RunCut,
	issue: string,
): Promise<number> {
	const state = await run_cut.current_state()
	const request = {
		issue,
		current_branch: state.branch,
		is_dirty: state.is_dirty,
		is_held: state.is_held,
	}
	const verdict = await run_cut_successor.classify(cut_record, request, await hold_target_here())

	if (verdict === HANDED_OFF_VERDICT) return report_handed_off(cut_record)

	if (verdict === 'stale') return report_stale_tree(cut_record, state.is_held)

	if (verdict === INCOMPLETE_VERDICT) return report_incomplete(cut_record)

	if (is_over_threshold_resume(cut_record)) return report_over()

	return await adopt(target, cut_record)
}

async function resume_carried(
	target: string,
	cut: RunCut,
	issue: string,
	is_expired: boolean,
): Promise<number> {
	if (await run_repair_attempt.prepare(issue, target)) {
		return report(FRESH_VERDICT, SUCCESS_EXIT_CODE)
	}

	return is_expired ? report_stale(cut) : await verify_and_adopt(target, cut, issue)
}

async function resume(target: string, issue: string): Promise<number> {
	const read = run_cut.read_cut(target)

	if (read.kind === 'none') return report(FRESH_VERDICT, SUCCESS_EXIT_CODE)

	if (read.kind === 'unreadable') return report_unreadable()

	return await resume_carried(target, read.cut, issue, read.kind === 'expired')
}

const run_cut_resume = {
	resume,
}

export { run_cut_resume }
