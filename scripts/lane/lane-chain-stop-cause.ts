import { run_review } from '#scripts/run/review/run-review'
import type { ChainRefusal, ChainStopCause } from './lane-ledger-schema-ship'

// The one identifier a `josh run:chain` stop is recorded under on its `chain` line, named from the
// stop's own fields — never from the stage's output, which the ledger does not hold
// (joshuafolkken/kit#9492). A procedural refusal is its own cause; any other hold is `held`.
// `run:review`'s exit codes 2, 3 and 5 are its moved gate, its unpinned change and its hand-over to the
// ship; exit 1 is a failure and any other exit code `exit-other`.
//
// **A hand-over is a stop by design** — `metrics-growth` passes the growth to the ship and
// `review-handover` passes round 1 to it — so `is_handover` tells them from the stops worth removing.

const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const REVIEW_STAGE = 'run:review'
const REVIEW_HANDOVER: ChainStopCause = 'review-handover'
const HANDOVERS: ReadonlySet<ChainStopCause> = new Set(['metrics-growth', REVIEW_HANDOVER])
const REVIEW_CAUSES = new Map<number, ChainStopCause>([
	[run_review.MOVED_EXIT_CODE, 'review-moved'],
	[run_review.UNPINNED_EXIT_CODE, 'review-unpinned'],
	[run_review.HANDOVER_EXIT_CODE, REVIEW_HANDOVER],
])

interface StopFacts {
	stage: string
	exit_code: number
	refusal?: ChainRefusal | undefined
}

function exit_cause(facts: StopFacts): ChainStopCause {
	const review = facts.stage === REVIEW_STAGE ? REVIEW_CAUSES.get(facts.exit_code) : undefined
	if (review !== undefined) return review

	return facts.exit_code === FAILURE_EXIT_CODE ? 'failed' : 'exit-other'
}

function cause_of(facts: StopFacts): ChainStopCause {
	if (facts.refusal !== undefined) return facts.refusal
	if (facts.exit_code === SUCCESS_EXIT_CODE) return 'held'

	return exit_cause(facts)
}

function is_handover(cause: ChainStopCause): boolean {
	return HANDOVERS.has(cause)
}

const lane_chain_stop_cause = { cause_of, is_handover }

export type { StopFacts }
export { lane_chain_stop_cause }
