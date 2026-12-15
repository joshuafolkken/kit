import { issue_cite } from '#scripts/issue/issue-cite'
import { session_cite } from '#scripts/issue/session-cite'
import { lane_registry } from '#scripts/lane/lane-registry'
import { lane_withdraw_closed } from '#scripts/lane/lane-withdraw-closed'
import { lane_yield } from '#scripts/lane/lane-yield'
import { run_event_scope } from '#scripts/run/event/run-event-scope'
import { run_event_stream, type RunEvent } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_park_release } from '#scripts/run/park/run-park-release'
import { run_stalled_park } from '#scripts/run/park/run-stalled-park'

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

// **A kept yielded lane is recorded, and parked at the cap** (joshuafolkken/kit#9594). The child is
// still active on the stream, so `backlog:drive` adopts it and asks `run:merge` again every pass: each
// kept collection is a note with its reason, and the `KEPT_CAP`-th turns into a park, which settles the
// child so the drive stops adopting it, and hands the close to a person.
const KEPT_CAP = 3
const KEPT_MARK = ' yielded lane kept: '
const KEPT_CAUSE = 'yielded lane kept'

// The launch or yield that starts the child's current attempt: kept notes before it are a past one's.
function is_attempt_start(event: RunEvent, child: string): boolean {
	if (run_event_scope.issue_named(event) !== child) return false

	return event.kind === run_event_stream.EVENT_KIND.CHILD_LAUNCH || lane_yield.is_yield_note(event)
}

function is_kept_note(event: RunEvent, child: string): boolean {
	return (
		event.kind === run_event_stream.EVENT_KIND.NOTE &&
		event.text.includes(KEPT_MARK) &&
		run_event_scope.issue_named(event) === child
	)
}

function kept_count(events: ReadonlyArray<RunEvent>, child: string): number {
	const start = events.findLastIndex((event) => is_attempt_start(event, child))

	return events.slice(start + 1).filter((event) => is_kept_note(event, child)).length
}

function park_comment(kept: string): string {
	return `Parked: \`run:merge\` kept this Issue's yielded lane ${String(KEPT_CAP)} times — ${kept}. Closing the lane deletes its branch, so a person decides.`
}

async function park_kept(child: string, kept: string): Promise<Collected> {
	if (await run_stalled_park.apply(child, park_comment(kept), KEPT_CAUSE)) {
		await run_park_release.release(child)
	}

	return {
		note: `${session_cite.issue(child)} parked: its yielded lane was kept — ${kept}.`,
		is_retry: false,
	}
}

async function on_kept(
	child: string,
	events: ReadonlyArray<RunEvent>,
	kept: string,
): Promise<Collected> {
	// This collection is the `kept_count + 1`-th: the `KEPT_CAP`-th parks.
	if (kept_count(events, child) + 1 >= KEPT_CAP) return await park_kept(child, kept)
	const cited = issue_cite.plain_for('program', child)

	await run_event_stream_emit.emit(run_event_stream.EVENT_KIND.NOTE, `${cited}${KEPT_MARK}${kept}`)

	return {
		note: `${session_cite.issue(child)} yielded, but its lane is kept: ${kept}.`,
		is_retry: false,
	}
}

/**
 * Close the open lane of `#<child>`, which gave it back (`lane-yield.ts`): the child noted its yield
 * from inside the lane, which it could not close, so the lane is closed here, named as the yield. A
 * lane already closed — a second `run:merge` — leaves nothing to do.
 */
async function collect_yield(child: string): Promise<Collected> {
	const lane = await lane_registry.find_open_lane(child)

	if (lane === undefined) return NOTHING_LEFT
	const events = await run_event_stream_emit.current_events()
	const reason = lane_yield.withdraw_reason(events, child)
	const person_reason = lane_yield.person_reason(events, child)
	const collected = await lane_withdraw_closed.withdraw_lane(lane, reason, 'yield', person_reason)

	if (collected.kept === undefined) return collected

	return await on_kept(child, events, collected.kept)
}

const run_merge_withdrawn = { KEPT_CAP, KEPT_MARK, UNMERGED_REASON, collect, collect_yield }

export type { Collected }
export { run_merge_withdrawn }
