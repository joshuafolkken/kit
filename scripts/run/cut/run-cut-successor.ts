import { git_command } from '#scripts/git/git-command'
import { run_step_evidence } from '#scripts/run/step/run-step-evidence'
import { run_cut, type CutResumeRequest, type RunCut } from './run-cut'
import { run_cut_report } from './run-cut-report'

// A cut whose successor adopted it and then exited (joshuafolkken/kit#9267). The record alone cannot
// tell that successor from a live one, so it blocked every later resume.

type CutResume = ReturnType<typeof run_cut.classify_resume>

const HEAD = 'HEAD'

// The successor may have committed the implementation before it exited. An unreadable count is no
// work, so the resume is refused.
async function has_commits(): Promise<boolean> {
	try {
		const base = await git_command.default_branch_reference()

		return (await git_command.commit_count_beyond(base, HEAD)) > 0
	} catch {
		return false
	}
}

// The hold and the process table must both confirm it; anything unread leaves the cut handed off.
async function is_successor_gone(issue: string, hold_target: string | undefined): Promise<boolean> {
	return (await run_step_evidence.read_owner(issue, hold_target)) === 'gone'
}

// `classify_resume`, except that a cut left by an exited successor is classified as if still declared.
// The issue, the branch and the hold are still checked. The record itself is untouched: `adopt_cut`
// spends it as before, inside the same `run:cut` lock.
async function classify(
	cut: RunCut,
	request: CutResumeRequest,
	hold_target: string | undefined,
): Promise<CutResume> {
	const verdict = run_cut.classify_resume(cut, request)
	const is_handed_off = verdict === run_cut_report.HANDED_OFF_VERDICT

	if (!is_handed_off || !(await is_successor_gone(request.issue, hold_target))) return verdict

	const is_dirty = request.is_dirty || (await has_commits())

	return run_cut.classify_resume({ ...cut, is_handed_off: true }, { ...request, is_dirty })
}

const run_cut_successor = { classify }

export { run_cut_successor }
