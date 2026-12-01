import type { LocalRead } from './run-board-read'

// A single run's start moves when it claims its lane: until then it is its process's start, from then
// the hold's claim (joshuafolkken/kit#9263). Where a start tells one run from another, this says the
// two starts are one run's.

// The issue of a single run that claimed its lane; `undefined` for a starting run and a `backlogrun`.
function claimed_issue({ run_name, starting_single, scope }: LocalRead): number | undefined {
	return run_name === undefined || starting_single !== undefined ? undefined : scope.issues[0]
}

/**
 * Whether `next` is the run `previous` read as starting, claimed since. An older run of the same
 * issue, whose end screen the board falls back to, started before it.
 */
function is_claim_of(previous: LocalRead | undefined, next: LocalRead): boolean {
	if (previous?.starting_single === undefined) return false
	const is_same_issue = claimed_issue(next) === previous.starting_single

	return is_same_issue && next.started_ms >= previous.started_ms
}

const run_board_claimed = { is_claim_of }

export { run_board_claimed }
