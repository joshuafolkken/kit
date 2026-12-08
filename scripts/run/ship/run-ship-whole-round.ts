import { review_final_round } from '#scripts/review/review-final-round'
import { review_post_conflict } from '#scripts/review/review-post-conflict'
import { review_round } from '#scripts/review/review-round'
import type { ReuseAnswer } from '#scripts/review/review-round-reuse'
import { review_round2, type RoundTwoAnswer } from '#scripts/review/review-round2'
import { run_ship_review_reason } from './run-ship-review-reason'
import { run_ship_reviewer } from './run-ship-reviewer'
import { run_ship_stop_cause } from './run-ship-stop-cause'
import type { StepResult } from './run-ship-sync'

// The final round that reads the whole change (joshuafolkken/kit#9267). It is due where the issue
// changed after the recorded round 1, so `review:round2`'s delta decision has nothing to say about it.

interface FinalBrief {
	checkpoint: string
	brief: ReadonlyArray<string>
}

// A checkpoint of its own: a phase the delta round passed read less than this round does.
const FINAL_BRIEF: FinalBrief = {
	checkpoint: 'two-whole',
	brief: ['review:brief', review_round.FULL_CHANGE_FLAG],
}

const ANSWER: RoundTwoAnswer = {
	verdict: review_round2.REQUIRED_VERDICT,
	code: review_round2.CODE.LIVE,
	reason: 'round 2 reads the whole change — the issue changed after the recorded round 1.',
}

const OWED_NOTE = 'round 1 already recorded — not reviewed again; round 2 reads the whole change.'
const UNKEPT_NOTE =
	'the final round could not be recorded as owed: no repository was found for this checkout.'

const { CHECK } = run_ship_stop_cause.CAUSE
const { STATE } = review_final_round

const GRANT = { AGAIN: 'lets both rounds run again', FINAL: 'grants one more final round' } as const

function spent_note(issue: string, granted: string): string {
	return [
		'the final review round is spent and the recorded review no longer covers this run — no further round.',
		`Record the decision with \`pnpm josh run:park ${issue}\`; an option taking the round names \`親（pnpm josh run:park ${issue} --clear）\` as its permission, which backlog:drive takes once per Issue (\`backlog-drive-parent-act.ts\`).`,
		`Once the owner answers, \`pnpm josh run:park ${issue} --clear\` ${granted}.`,
	].join('\n')
}

// Round 1 run again would count the cap anew, so a spent final round refuses it. A resolved merge
// conflict is reviewed outside the cap (`prompts/review.md` → "Review round cap"). With the cap not
// spent, round 1 reads the whole change itself, so no final round is owed for it.
async function rerun_refusal(issue: string): Promise<StepResult | undefined> {
	const issue_number = Number(issue)

	if (review_final_round.read(issue_number) !== STATE.SPENT) {
		review_final_round.clear(issue_number)

		return undefined
	}

	if (await review_post_conflict.is_post_conflict(issue_number)) return undefined

	return run_ship_reviewer.failure(spent_note(issue, GRANT.AGAIN), CHECK)
}

// Round 1 stands, so nothing is reviewed here: the marker carries the owed round to round 2, across a
// relaunch. No ledger row is written, because no round was skipped as reviewed.
function open(issue: string, reused: ReuseAnswer): StepResult {
	const issue_number = Number(issue)

	if (review_final_round.read(issue_number) === STATE.SPENT) {
		return run_ship_reviewer.failure(spent_note(issue, GRANT.FINAL), CHECK)
	}

	if (!review_final_round.mark(issue_number, STATE.OWED)) {
		return run_ship_reviewer.failure(UNKEPT_NOTE, CHECK)
	}

	const reason = run_ship_review_reason.reused(reused)

	return { code: run_ship_reviewer.SUCCESS_EXIT_CODE, out: OWED_NOTE, is_skipped: true, reason }
}

const run_ship_whole_round = { ANSWER, FINAL_BRIEF, open, rerun_refusal }

export type { FinalBrief }
export { run_ship_whole_round }
