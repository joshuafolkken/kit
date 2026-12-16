import { session_cite } from '#scripts/issue/session-cite'
import { lane_registry } from '#scripts/lane/lane-registry'
import { lane_withdraw_closed } from '#scripts/lane/lane-withdraw-closed'
import { lane_yield } from '#scripts/lane/lane-yield'
import { run_event_scope } from '#scripts/run/event/run-event-scope'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_label } from '#scripts/run/label/run-label'

// The lane of a child `run:merge` booked `withdrawn` (joshuafolkken/kit#4916). A person's
// `lane:withdraw` already stopped the child, closed its lane and put itself on the stream, so nothing is
// left to do. A child whose issue closed without a merge had no such withdrawal: its lane is still open,
// so it is withdrawn here through the `run:wake` sweep's guarded path — kept where its branch has
// commits on no remote, else stopped, its work stashed, the lane closed and the withdrawal put on the
// stream — and never booked as a merge. A withdrawal that could not read the child stopped and closed
// nothing, so it asks for a retry rather than leak the lane.

const UNMERGED_REASON = 'its issue was closed without a merged pull request'

interface Collected {
	// The withdrawal's note, or `undefined` where a withdrawal is on the stream or no lane is open.
	note: string | undefined
	is_retry: boolean
}

const NOTHING_LEFT: Collected = { note: undefined, is_retry: false }

/** Withdraw `#<child>`'s open lane unless a withdrawal that closed it is already on the stream. */
async function collect(child: string): Promise<Collected> {
	const events = await run_event_stream_emit.current_events()

	if (run_event_scope.is_withdrawn(events, child)) return NOTHING_LEFT
	const lane = await lane_registry.find_open_lane(child)

	return lane === undefined
		? NOTHING_LEFT
		: await lane_withdraw_closed.withdraw_lane(lane, UNMERGED_REASON, 'merge')
}

// **A yielded lane with commits on no remote is kept, and resumes** (joshuafolkken/kit#9766): closing
// it would delete its branch, so the lane stays and only its `in-progress` comes off, which puts the
// issue back among the candidates. The drive does not adopt it again (`backlog-drive-adopt.ts`), its
// retained plan holds its paths and holds it back until the holder ends, and the relaunch's
// `lane:launch` resumes in the kept lane (`lane-launch-cli.ts`). The keep goes on the stream, so the
// yield cap does not count a yield that only waits on its holder (`backlog-yield-cap.ts`).
async function keep_yield(child: string): Promise<Collected> {
	await run_label.unmark(child)
	await lane_yield.record_kept(child)

	return {
		note: `${session_cite.issue(child)} yielded; its lane is kept with its unpushed commits and resumes once the holding lane ends.`,
		is_retry: false,
	}
}

/**
 * Close the open lane of `#<child>`, which gave it back (`lane-yield.ts`): the child noted its yield
 * from inside the lane, which it could not close, so the lane is closed here, named as the yield — or
 * kept where its branch has commits on no remote. A lane already closed — a second `run:merge` —
 * leaves nothing to do.
 */
async function collect_yield(child: string): Promise<Collected> {
	const lane = await lane_registry.find_open_lane(child)

	if (lane === undefined) return NOTHING_LEFT
	if (await lane_withdraw_closed.has_unpushed(lane.branch)) return await keep_yield(child)
	const reason = lane_yield.withdraw_reason(await run_event_stream_emit.current_events(), child)

	return await lane_withdraw_closed.withdraw_lane(lane, reason, 'yield')
}

const run_merge_withdrawn = { UNMERGED_REASON, collect, collect_yield }

export type { Collected }
export { run_merge_withdrawn }
