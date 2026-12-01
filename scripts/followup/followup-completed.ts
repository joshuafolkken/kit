// The line followup prints once its whole workflow has finished. A failed merge and a stop for a
// human merge both throw before it, and only `--no-merge`, which a ship never passes, prints it
// unmerged: in a ship's output the line proves the merge. A missing line proves nothing, as a failed
// completion step does not print it (joshuafolkken/kit#9274).

const COMPLETED_LINE = '✅ PR followup completed.'

function is_completed(out: string | undefined): boolean {
	return out?.split('\n').includes(COMPLETED_LINE) ?? false
}

const followup_completed = { COMPLETED_LINE, is_completed }

export { followup_completed }
