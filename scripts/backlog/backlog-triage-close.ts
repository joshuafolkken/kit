import { epic_close } from '#scripts/epic/epic-close'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { MEASURED_LABEL } from '#scripts/issue/issue-labels'
import { session_cite } from '#scripts/issue/session-cite'
import { run_park } from '#scripts/run/park/run-park'
import { run_park_release } from '#scripts/run/park/run-park-release'

// The close an adopted closing option takes (joshuafolkken/kit#7805): the parked child closed as not
// planned with the adopt's reason as its comment, the epics it completes closed, and its lane returned
// the way `josh issue:premise-unmet` ends — no requeue, so no restarted lane meets the same plan with
// no way to close it. The release is `run_park_release`'s: the adopt runs from the parent's checkout,
// whose hold is another run's, and a bare `run:hold --release` there answers `held`. The decision and
// the park clear come before it
// (`backlog-triage-adopt.ts`), so a failed close names what was written and a re-run closes it.
//
// **A no-diff investigation lane closes through the same path as completed** (joshuafolkken/kit#7821):
// `run:cut <N> --deliverable <url>` from the lane child's own checkout, whose hold is its own, so the
// release returns it. No pull request closes it, so the `measured` label goes on first, as
// `issue:measured`'s does: it is what `issue-merged.ts` reads as the run's own close, so the parent's
// `run:merge` counts the child merged rather than withdrawn (`run-merge-signals.ts` →
// `read_is_withdrawn`). Only the label, the state reason and the comment differ.

const SUCCESS_EXIT_CODE = 0
const WRITTEN_HEAD = 'decision recorded and park cleared, but'

type CloseResult = { next: string } | { problem: string }
type CloseReason = 'not_planned' | 'completed'

interface Closing {
	reason: CloseReason
	comment: string
	// What was already written when the close fails, so a re-run is named against it.
	written: string
	// The label put on before the close, so every sweep reads it with the closed event.
	label?: string
	// The lane child's own close from its checkout, which records its end as a park does.
	is_lane_end?: boolean
}

// The problem of a label that did not go on, or `undefined` when none was asked for or it applied.
async function label_problem(
	issue: string,
	label: string | undefined,
): Promise<string | undefined> {
	if (label === undefined) return undefined
	const write = await git_gh_command.issue_apply_label(issue, label)

	if (write.is_applied) return undefined

	return `labelling ${session_cite.issue(issue)} ${label} failed (${write.reason}); re-run this command`
}

const LABEL: Readonly<Record<CloseReason, string>> = {
	not_planned: 'closed as not planned',
	completed: 'closed as completed',
}

// The close's tail once the Issue is closed: completed epics closed, the lane child's own end recorded,
// the lane returned. **A lane end writes the park record** (joshuafolkken/kit#10039): the closed Issue is
// the stop's record, and the park record is the one local mark the lane `Stop` hook reads
// (`lane_park.is_unrecorded_end`), so the child is not bounced into parking a closed Issue.
async function after_close(issue: string, closing: Closing): Promise<number> {
	await epic_close.close_completed_epics({ issue_number: issue, is_merged: true })
	if (closing.is_lane_end === true) run_park.record(issue, process.cwd())

	return await run_park_release.release(issue)
}

async function close_with(issue: string, closing: Closing): Promise<CloseResult> {
	const labelled = await label_problem(issue, closing.label)

	if (labelled !== undefined) return { problem: labelled }
	const is_closed = await git_gh_command.issue_close(issue, closing.comment, closing.reason)

	if (!is_closed) {
		return {
			problem: `${closing.written} closing ${session_cite.issue(issue)} failed; re-run this command`,
		}
	}

	const released = await after_close(issue, closing)
	const label = LABEL[closing.reason]

	if (released === SUCCESS_EXIT_CODE) return { next: `${label} · lane returned, not requeued` }

	return { problem: `${label}, but the release failed; run: pnpm josh run:release ${issue}` }
}

async function close(issue: string, reason: string): Promise<CloseResult> {
	return await close_with(issue, {
		reason: 'not_planned',
		comment: `Closed as not planned by an adopted park option (\`backlog:triage --adopt\`): ${reason}`,
		written: WRITTEN_HEAD,
	})
}

async function close_completed(issue: string, deliverable: string): Promise<CloseResult> {
	return await close_with(issue, {
		reason: 'completed',
		comment: `Closed as completed: the investigation is done and its deliverable is ${deliverable} (\`run:cut --deliverable\`).`,
		written: `${MEASURED_LABEL} labelled, but`,
		label: MEASURED_LABEL,
		is_lane_end: true,
	})
}

const backlog_triage_close = { close, close_completed }

export type { CloseResult }
export { backlog_triage_close }
