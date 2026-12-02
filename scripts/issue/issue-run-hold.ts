import {
	ALREADY_DONE_LABEL,
	has_label_name,
	has_parked_label,
	IN_PROGRESS_LABEL,
} from '#scripts/issue/issue-labels'

// **The one answer to "does a run hold this issue now"**: `in-progress` with no park label. A parked
// child can still carry `in-progress` while it waits on a person, so the label alone reads it
// running. `lane:list` (`epic-busy.ts`), `run:add` and the board each asked it their own way and
// disagreed on the same labels (joshuafolkken/kit#6535), so all three read it here.
function is_held(labels: ReadonlyArray<string>): boolean {
	return has_label_name(labels, IN_PROGRESS_LABEL) && !has_parked_label(labels)
}

// **Parked with its work unfinished** (joshuafolkken/kit#9307): a park label other than
// `already-done`, whose run reports the work already on the default branch. Parking usually strips
// `in-progress`, and `is_held` lets it go either way, yet its branch still carries the work — a
// reader that also sees the issue's lane open keeps it holding its declared paths, never a seat.
function is_parked_in_flight(labels: ReadonlyArray<string>): boolean {
	return has_parked_label(labels) && !has_label_name(labels, ALREADY_DONE_LABEL)
}

const issue_run_hold = { is_held, is_parked_in_flight }

export { issue_run_hold }
