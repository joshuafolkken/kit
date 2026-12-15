import type { JoshResult } from '#scripts/josh/josh-run'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_ledger_write } from '#scripts/lane/lane-ledger-write'
import { review_attest, type ReviewSlot } from '#scripts/review/review-attest'
import { review_interaction } from '#scripts/review/review-interaction'
import { review_level_here } from '#scripts/review/review-level-here'
import { review_post_conflict } from '#scripts/review/review-post-conflict'
import type { RetryTrigger } from '#scripts/review/review-prompt-level'
import { review_record } from '#scripts/review/review-record'
import { review_reviewed_tree } from '#scripts/review/review-reviewed-tree'
import { review_round } from '#scripts/review/review-round'
import { review_round_reuse, type ReuseAnswer } from '#scripts/review/review-round-reuse'
import { review_round2, type RoundTwoAnswer } from '#scripts/review/review-round2'
import { run_review } from '#scripts/run/review/run-review'
import { run_step_evidence } from '#scripts/run/step/run-step-evidence'
import { run_ship_final_review } from './run-ship-final-review'
import { run_ship_review } from './run-ship-review'
import { run_ship_review_checkpoint, type RetryPhase } from './run-ship-review-checkpoint'
import { run_ship_review_reason } from './run-ship-review-reason'
import { run_ship_review_record } from './run-ship-review-record'
import { run_ship_reviewer } from './run-ship-reviewer'
import { run_ship_round_two_ledger } from './run-ship-round-two-ledger'
import { run_ship_scoped } from './run-ship-scoped'
import { run_ship_stop_cause } from './run-ship-stop-cause'
import type { StepResult } from './run-ship-sync'
import { run_ship_whole_round, type FinalBrief } from './run-ship-whole-round'

// The side effects of `josh ship --review`: the round-1 review — open, launch, join, attest and
// record — run by the supervisor beside the gate rather than across agent turns. Each step is the
// existing command or mechanism, composed rather than cloned:
//
// 1. `run:review` starts the gate detached and mints the brief — the nonce `review:attest` checks.
// 2. the reviewer is launched the way `run:wake` launches a session — `agent_argv` under the reviewer
//    profile, `detached_launch.launch_attached` to wait for its exit — handed the brief by path
//    (`run-ship-reviewer.ts`).
// 3. `run:review --join` blocks a verdict over a red gate; `review:attest --check` refuses a review
//    that read another checkout; `review:record` writes the round the merge gate reads.
//
// **Round 1's local fixes and round 2 stay inside the supervisor**. A round-1
// reviewer that fixed its local Mediums in place changed the tree the background gate read, so that
// join drains the gate rather than judging it — the ship's gate stage re-runs on the fixed tree. After
// sync and round 1, `round_two_stage` asks `review:round2 --record <N>` whether the fix delta owes a
// second round, and on `required` runs it through the same commands the chain does: the scoped pair
// `review:brief` requires, `review:brief --round 2`, a fresh reviewer session, attest and record.
//
// **A precondition the supervisor can meet itself is met, not stopped on**.
// The scoped pair `run:review` and the local gate refuse without is run in place when this tree has no
// green record, and a round-1 fix is counted only once that pair is green on the fixed tree.
//
// **Every failure returns control to the agent**: a non-zero step, a reviewer that did not finish, an
// unreadable findings file, a High or an unfixed Medium in round 1, and anything but a clean round 2 —
// recorded first, because the round was attested, then routed back.

const RUN_REVIEW = 'run:review'

// `--record` names the issue whose ledger dispositions decide round 1's closure, and where a skip
// is commented (joshuafolkken/kit#5286).
function round_two_decision(issue: string): ReadonlyArray<string> {
	return ['review:round2', '--record', issue, '--json']
}

const REVIEW_BRIEF = 'review:brief'
const DELTA_FINAL: FinalBrief = { checkpoint: 'two', brief: [REVIEW_BRIEF, '--round', '2'] }
const INTERACTION_BRIEF = [REVIEW_BRIEF, run_ship_review_record.INTERACTION_FLAG]
const UNREADABLE_DECISION_NOTE = 'review:round2 printed no decision josh ship can read:'

const FIXED_JOIN_NOTE =
	'the round-1 gate read the tree before the review fixes — drained, not judged; the gate re-runs once the tree is fixed.'
const ROUND_TWO_SKIPPED_NOTE = 'round 2 not due — nothing left to verify; shipping on.'
const ROUND_ONE_RECORDED_NOTE =
	'round 1 already recorded — reused, not reviewed again; round 2 decides on the fix delta before the commit.'

// The scoped pair's precondition, met by the supervisor itself rather than stopped on,
// single-sourced with the preflight and gate stages.
const { run_phases, scoped_pair } = run_ship_scoped
const { CAUSE } = run_ship_stop_cause
const { CODE, INTERACTION } = review_attest.REVIEW_SLOT
// `run:review` opens code's brief alone here: the interaction slot's is the ship's own open beside it.
const ROUND_ONE_OPENS: Readonly<Record<ReviewSlot, ReadonlyArray<string>>> = {
	code: [RUN_REVIEW, run_review.CODE_ONLY_FLAG],
	interaction: INTERACTION_BRIEF,
}
const {
	attest_phase,
	current_verdict,
	failure,
	josh,
	note,
	paths,
	reviewed,
	reviewed_together,
	ROUND_ONE,
	ROUND_TWO,
	SUCCESS_EXIT_CODE,
	tagged,
	tagged_phase,
} = run_ship_reviewer
const { is_fix_verified, outcome_for_round, record_and_route } = run_ship_review_record

// A red join blocks unless the reviewer fixed findings in place: the background gate then read the
// tree before the fixes, so its verdict describes a tree that no longer exists. The join still ran to
// its end, so the gate stage that follows never races it. Any fix drains it, not only a round whose
// every finding was fixed — a partial fix moved the tree just the same, and the round then stops on its
// unfixed finding at the record rather than on a `Gate RED` the gate never earned.
// Either slot's reviewer fixing in place moved the tree.
function has_fixes(slots: ReadonlyArray<ReviewSlot>): boolean {
	return slots.some((slot) =>
		run_ship_review.has_fixes(stamp_file.read_stamp_text(paths(slot).findings)),
	)
}

// **The tree is asked first, the findings file second** (joshuafolkken/kit#4774): a gate that passed on
// a tree that has since moved exits the join with its own code, which drains it whatever the reviewer
// wrote, or failed to write, at its findings path. An unpinned change is never drained
// (joshuafolkken/kit#4770): a reviewer's fix moved the tree, not the probe's answer.
function is_drained(code: number, slots: ReadonlyArray<ReviewSlot>): boolean {
	if (code === run_review.UNPINNED_EXIT_CODE) return false

	return code === run_review.MOVED_EXIT_CODE || has_fixes(slots)
}

async function join_gate(slots: ReadonlyArray<ReviewSlot>): Promise<JoshResult> {
	const joined = await josh([RUN_REVIEW, '--join'])

	if (joined.code === SUCCESS_EXIT_CODE || !is_drained(joined.code, slots)) return joined

	note(FIXED_JOIN_NOTE)

	return { code: SUCCESS_EXIT_CODE, out: joined.out }
}

async function round_one_record(
	issue: string,
	slot: ReviewSlot,
	is_verified: boolean,
): Promise<StepResult> {
	const round =
		slot === CODE
			? review_round.from_brief(stamp_file.read_stamp_text(paths(slot).brief) ?? '')
			: ROUND_ONE

	return await record_and_route(
		issue,
		(verdict) =>
			is_verified ? outcome_for_round(round, verdict) : run_ship_review.UNVERIFIED_OUTCOME,
		slot,
	)
}

// Both reviews' reports in one result, stopped on the first slot that stopped — so a fix answers
// every finding at once (joshuafolkken/kit#4672).
function merged(results: ReadonlyArray<StepResult>): StepResult {
	const out = results.map((result) => result.out).join('\n')
	const stopped = results.find((result) => result.code !== SUCCESS_EXIT_CODE)

	return stopped === undefined ? { code: SUCCESS_EXIT_CODE, out } : { ...stopped, out }
}

async function record_slots(issue: string, slots: ReadonlyArray<ReviewSlot>): Promise<StepResult> {
	const is_verified = await is_fix_verified(slots)
	const results: Array<StepResult> = []

	for (const slot of slots) {
		// eslint-disable-next-line no-await-in-loop -- one `review:record` at a time: each appends to the issue's ledger
		const result = await round_one_record(issue, slot, is_verified)

		results.push(result)
	}

	return merged(results)
}

// A round that had nothing to review: it passes, and the ship does not time it as a review that ran.
function skipped(out: string): StepResult {
	return { code: SUCCESS_EXIT_CODE, out, is_skipped: true }
}

// How the ship's round 1 ended, for `josh lane:stats` to count the rounds that passed with no fix
// (joshuafolkken/kit#4620). An unreadable verdict is no outcome; the round stops on it as infra. A
// round whose `review:record` failed is not counted either: the relaunch re-runs it, and that run is
// the one that ended.
async function record_outcome(issue: string, verdict: string, cause?: string): Promise<void> {
	if (
		verdict === run_ship_review.VERDICT.INVALID ||
		cause === CAUSE.CHECK ||
		review_round.from_brief(stamp_file.read_stamp_text(paths(CODE).brief) ?? '') === ROUND_TWO
	) {
		return
	}

	await lane_ledger_write.record_round_one({ issue: Number(issue), verdict })
}

// Over every slot: either slot's fix moved the tree round 1 is gated on, so the round is `fixed`, and
// an unreadable slot leaves it uncounted.
function round_one_kind(slots: ReadonlyArray<ReviewSlot>): string {
	const kinds = new Set(slots.map((slot) => current_verdict(slot).kind))
	const { FIXED, INVALID } = run_ship_review.VERDICT

	if (kinds.has(INVALID)) return INVALID

	return kinds.has(FIXED) ? FIXED : current_verdict().kind
}

// A round that stops on a finding — a fix the scoped pair did not get green included — is counted as
// `blocking`, and marks its round reusable however the fix then moves the tree. Written once, over
// every slot's result.
async function code_round_one_record(
	issue: string,
	slots: ReadonlyArray<ReviewSlot>,
): Promise<StepResult> {
	const kind = round_one_kind(slots)
	const recorded = await record_slots(issue, slots)
	const is_stopped = recorded.cause === CAUSE.FINDING

	review_reviewed_tree.mark_stopped(Number(issue), is_stopped)
	await record_outcome(issue, is_stopped ? run_ship_review.VERDICT.BLOCKING : kind, recorded.cause)

	return recorded
}

// `run:review` alone takes the implementer's `--unpinned-ok "<reason>"`; the interaction brief runs no
// `test:pinned` check for it to carry past.
function round_one_opens(
	slots: ReadonlyArray<ReviewSlot>,
	unpinned_ok: ReadonlyArray<string>,
): Array<{ open: ReadonlyArray<string>; slot: ReviewSlot }> {
	return slots.map((slot) => ({
		open: slot === CODE ? [...ROUND_ONE_OPENS[slot], ...unpinned_ok] : ROUND_ONE_OPENS[slot],
		slot,
	}))
}

// Round 1's reviewers side by side, each launch naming `retry` when the round is a rerun.
function round_one_provider(
	issue: string,
	slots: ReadonlyArray<ReviewSlot>,
	unpinned_ok: ReadonlyArray<string>,
	retry: RetryTrigger | undefined,
): ReturnType<typeof reviewed_together> {
	const prompt_of = run_ship_review.round_one_prompt(retry)

	return reviewed_together(round_one_opens(slots, unpinned_ok), prompt_of, issue, ROUND_ONE)
}

// The provider step: a rerun the checkpoint drives names its retry; the first launch names the round's
// own cause — a resolved conflict or a stale record — if any. The ledger's round-one record lands only
// once the round ends, so a relaunch still reads as post-conflict and the retry must win
// (joshuafolkken/kit#8492, joshuafolkken/kit#8494).
function round_one_phase(
	issue: string,
	slots: ReadonlyArray<ReviewSlot>,
	unpinned_ok: ReadonlyArray<string>,
	cause: RetryTrigger | undefined,
): RetryPhase {
	return async (retry) =>
		await run_phases(round_one_provider(issue, slots, unpinned_ok, retry ?? cause))
}

// A recorded round 1 attested on this branch, its tree held or moved only where round 2 reads: the
// stage is skipped, and the event stream says why (joshuafolkken/kit#5296). One whose issue changed
// hands the whole change to round 2 (`run-ship-whole-round.ts`).
async function reused_round(issue: string, reused: ReuseAnswer): Promise<StepResult> {
	if (reused.reuse === review_round_reuse.REUSE.WHOLE) {
		return run_ship_whole_round.open(issue, reused)
	}

	await record_outcome(issue, lane_ledger_write.ROUND_ONE_REUSED)

	return { ...skipped(ROUND_ONE_RECORDED_NOTE), reason: run_ship_review_reason.reused(reused) }
}

// A stale record narrows nothing: the next round reads the whole change under the new specification,
// and its launches name the stale rerun (joshuafolkken/kit#8379).
async function rerun_cause(issue: string, is_stale: boolean): Promise<RetryTrigger | undefined> {
	if (is_stale) review_reviewed_tree.discard()

	return await review_post_conflict.trigger(Number(issue), is_stale)
}

// The round-1 review, after the gate `run:review` waits on: scoped pair → open each slot's brief → their reviewers side by
// side → join → attest → record, stopping at the first that did not pass.
async function round_one_stage(
	issue: string,
	is_stale: boolean,
	slots: ReadonlyArray<ReviewSlot>,
	unpinned_ok: ReadonlyArray<string>,
): Promise<StepResult> {
	// The reuse question `review:record --check` answers too (`review-round-reuse.ts`).
	const reused = await review_round_reuse.answer(Number(issue), is_stale)

	if (reused.reuse !== review_round_reuse.REUSE.AGAIN) return await reused_round(issue, reused)

	const refused = await run_ship_whole_round.rerun_refusal(issue)

	if (refused !== undefined) return refused
	const cause = await rerun_cause(issue, is_stale)
	const ran = await run_ship_review_checkpoint.run(
		issue,
		`one-${slots.join('-')}`,
		[
			['scoped', tagged_phase(CAUSE.CHECK, scoped_pair)],
			['provider', round_one_phase(issue, slots, unpinned_ok, cause)],
			['gate', tagged_phase(CAUSE.CHECK, async () => await join_gate(slots))],
			['attest', attest_phase],
			['record', async () => await code_round_one_record(issue, slots)],
		],
		is_stale,
	)

	return { ...ran, reason: run_ship_review_reason.ran(reused) }
}

// The interaction review alone (joshuafolkken/kit#4276), after a reused round 1: scoped pair →
// `review:brief --interaction` → reviewer → attest → `review:record --interaction`. Its fixes are
// verified as round 1's are; no join, since round 1 already drained the gate.
async function interaction_stage(issue: string): Promise<StepResult> {
	const opens = [{ open: INTERACTION_BRIEF, slot: INTERACTION }]

	const provider = reviewed_together(opens, run_ship_review.reviewer_prompt, issue, ROUND_ONE)

	return await run_ship_review_checkpoint.run(
		issue,
		'interaction',
		[
			['scoped', tagged_phase(CAUSE.CHECK, scoped_pair)],
			['provider', async () => await run_phases(provider)],
			['attest', attest_phase],
			['record', async () => await record_slots(issue, [INTERACTION])],
		],
		await review_round_reuse.is_stale_here(),
	)
}

async function due_slots(issue: string): Promise<ReadonlyArray<ReviewSlot>> {
	return review_interaction.round_one_slots(await review_interaction.status(Number(issue)))
}

async function is_interaction_due(issue: string): Promise<boolean> {
	const slots = await due_slots(issue)

	return slots.includes(INTERACTION)
}

// Owed after a round 1 that passed and is still not recorded — so a relaunched ship whose round 1 is
// recorded still owes it.
async function is_interaction_owed(issue: string, first: StepResult): Promise<boolean> {
	if (first.code !== SUCCESS_EXIT_CODE) return false

	return await is_interaction_due(issue)
}

// Both passes' output under round 1's reason: the interaction pass ran, so the stage is never skipped.
function after_interaction(first: StepResult, second: StepResult): StepResult {
	const out = [first.out, second.out].join('\n')
	const { reason } = first

	return { code: SUCCESS_EXIT_CODE, out, ...(reason !== undefined && { reason }) }
}

// Level `low` launches no reviewer: its round is one zero-finding line, written unless one is there.
async function low_stage(issue: string): Promise<StepResult> {
	const { LOW_LINE } = review_level_here
	const present = await review_record.check(Number(issue))

	if (present.status !== 'missing') return skipped(LOW_LINE)
	const recorded = await josh(['review:record', '--issue', issue])

	return recorded.code === SUCCESS_EXIT_CODE ? skipped(`${recorded.out}\n${LOW_LINE}`) : recorded
}

// **The interaction review runs beside round 1 where it is due and not yet recorded**
// (joshuafolkken/kit#4672), so the two take one wait and one stop. **It is asked again after a round 1
// that passed**: a reused round 1 still owes it, and a round-1 fix may be the first to touch the run
// tooling — either way it then runs alone. The first stop is returned as it is.
async function reviewed_stage(
	issue: string,
	is_stale: boolean,
	unpinned_ok: ReadonlyArray<string>,
): Promise<StepResult> {
	const slots = await due_slots(issue)
	const first = await round_one_stage(issue, is_stale, slots, unpinned_ok)

	if (!(await is_interaction_owed(issue, first))) return first

	const second = await interaction_stage(issue)

	if (second.code !== SUCCESS_EXIT_CODE) return second

	return after_interaction(first, second)
}

async function review_stage(
	issue: string,
	is_stale = false,
	unpinned_ok: ReadonlyArray<string> = [],
): Promise<StepResult> {
	if (await review_level_here.is_low()) return await low_stage(issue)

	return await reviewed_stage(issue, is_stale, unpinned_ok)
}

// The round-2 verification pass, after sync and beside the gate: due only when the round-1 fix
// delta says so, then scoped pair → brief → fresh reviewer → attest → record.
//
// **The decision is read as JSON and recorded in the lane ledger**, so `josh lane:stats` can count
// the period's round-2 runs and skips by their reason code (joshuafolkken/kit#4064): a skip when
// decided, a required run once it returns (`acted_round_two`). Output it cannot parse stops the
// ship rather than guessing a verdict.
async function reviewed_round_two(
	issue: string,
	{ checkpoint, brief }: FinalBrief,
): Promise<StepResult> {
	const provider = reviewed(brief, run_ship_review.verification_prompt, issue, ROUND_TWO)

	return await run_ship_review_checkpoint.run(
		issue,
		checkpoint,
		[
			['scoped', tagged_phase(CAUSE.CHECK, scoped_pair)],
			['provider', async () => await run_phases(provider)],
			['attest', attest_phase],
			['record', async () => await record_and_route(issue, run_ship_review.round_two_outcome)],
		],
		await review_round_reuse.is_stale_here(),
	)
}

// A skip is recorded as decided; a run once it has an outcome (`run-ship-round-two-ledger.ts`).
async function acted_round_two(
	issue: string,
	answer: RoundTwoAnswer,
	final: FinalBrief,
): Promise<StepResult> {
	if (answer.verdict !== review_round2.REQUIRED_VERDICT) {
		await run_ship_round_two_ledger.record(issue, answer)

		return skipped(`${answer.verdict}\n${ROUND_TWO_SKIPPED_NOTE}`)
	}

	const result = await reviewed_round_two(issue, final)

	await run_ship_round_two_ledger.record(issue, answer, result)

	return result
}

async function execute_round_two_stage(issue: string): Promise<StepResult> {
	const decision = await josh(round_two_decision(issue))

	if (decision.code !== SUCCESS_EXIT_CODE) return tagged(CAUSE.CHECK, decision)

	const answer = review_round2.parse_json(decision.out)

	if (answer === undefined) {
		return failure(`${UNREADABLE_DECISION_NOTE}\n${decision.out}`, CAUSE.CHECK)
	}

	note(answer.reason)

	return await acted_round_two(issue, answer, DELTA_FINAL)
}

// An owed whole-change round is never put to the delta decision, which could skip it.
async function due_round_two(issue: string): Promise<StepResult> {
	if (run_step_evidence.read_review(issue) !== 'owed') return await execute_round_two_stage(issue)

	const { ANSWER, FINAL_BRIEF } = run_ship_whole_round

	note(ANSWER.reason)

	return await acted_round_two(issue, ANSWER, FINAL_BRIEF)
}

async function round_two_stage(issue: string): Promise<StepResult> {
	if (await review_level_here.is_low()) return skipped(review_level_here.LOW_LINE)

	return await run_ship_final_review.run(issue, async () => await due_round_two(issue))
}

const run_ship_review_steps = { review_stage, round_two_stage }

export { run_ship_review_steps }
