import type { LocalRead } from './run-board-read'

// A starting single run's start moves (joshuafolkken/kit#9263): it is its first living process's — the
// `run:handoff` command's, then the worker's once that command exits — and the hold's claim from when
// it claims its lane. Where a start tells one run from another, this says the two starts are one run's.

// The issue of a single run, starting or claimed; `undefined` for a `backlogrun`.
function single_issue({ run_name, scope }: LocalRead): number | undefined {
	return run_name === undefined ? undefined : scope.issues[0]
}

/**
 * Whether `next` is the run `previous` read as starting, its start moved since. An older run of the
 * same issue, whose end screen the board falls back to, started before it.
 */
function has_start_moved(previous: LocalRead | undefined, next: LocalRead): boolean {
	if (previous?.starting_single === undefined) return false
	const is_same_issue = single_issue(next) === previous.starting_single

	return is_same_issue && next.started_ms >= previous.started_ms
}

const run_board_claimed = { has_start_moved }

export { run_board_claimed }
