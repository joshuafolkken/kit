import { has_label_name, NEEDS_DECISION_LABEL } from '#scripts/issue/issue-labels'
import { run_board_decision } from './run-board-decision'
import { run_board_kind } from './run-board-kind'
import type { BoardPlan, BoardRow } from './run-board-layout-types'

// joshuafolkken/kit#9263: a handed-off single run that parks releases its hold and writes no event, and
// its issue is outside the plan's scope, so neither a status nor a planned child draws it. Its lane's
// record is still open and the listing carries its issue's label, so its 🙋 row is read from the two.
// A cleared label, a closed issue or a closed lane takes the row away.

function is_parked(number: number, plan: BoardPlan): boolean {
	return has_label_name(plan.labels.get(number) ?? [], NEEDS_DECISION_LABEL)
}

function row_of(number: number, plan: BoardPlan): BoardRow {
	return {
		number,
		title: plan.context.titles.get(number),
		...run_board_kind.marks_of(plan.labels.get(number)),
		state: 'human',
		status: undefined,
		waits: [],
		reason: run_board_decision.plan_reason(number, plan),
	}
}

// The open lanes parked for a decision that no other row draws, a blocker's row (`rows_of` of
// `run-board-decision-rows.ts`) among them.
function rows_of(
	plan: BoardPlan,
	open_lanes: ReadonlySet<string>,
	drawn: ReadonlySet<number>,
): Array<BoardRow> {
	const blockers = new Set((plan.decision_blockers ?? []).map((blocker) => blocker.number))

	return [...open_lanes]
		.map(Number)
		.filter((number) => !drawn.has(number) && !blockers.has(number))
		.filter((number) => is_parked(number, plan))
		.map((number) => row_of(number, plan))
}

const run_board_parked_lane = { rows_of }

export { run_board_parked_lane }
