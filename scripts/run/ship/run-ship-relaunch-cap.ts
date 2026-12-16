import { issue_cite } from '#scripts/issue/issue-cite'
import { RUN_STALLED_LABEL } from '#scripts/issue/issue-labels'
import { telegram_notify } from '#scripts/notify/telegram-notify'
import { run_event_scope } from '#scripts/run/event/run-event-scope'
import { run_event_stream, type RunEvent } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_stalled, type ParkStop } from '#scripts/run/park/run-stalled'
import { run_stalled_park } from '#scripts/run/park/run-stalled-park'
import { run_ship_park_prose } from './run-ship-park-prose'
import { run_ship_stage } from './run-ship-stage'
import { run_ship_stop_cause } from './run-ship-stop-cause'
import { run_ship_stop_text } from './run-ship-stop-text'

// How many times a stopped ship relaunches its lane child before the issue goes to a person. A child
// that keeps stopping — the same red check, a finding it cannot close — would otherwise relaunch
// without end, one ship's cost each time, with nobody told (joshuafolkken/kit#3999).
//
// **The count is the issue's `ship-stop` events since its last fresh dispatch**: a relaunch into the
// lane emits no `child-launch`, a dispatch does, so a re-dispatched issue starts a new budget. The
// current stop is emitted before the count is read, so it is part of it. Past the cap the issue is
// parked with `run:stalled`, which every offer and the lane broker already refuse to start.
// The whole stream is read, not the run's carry scope: the count scopes itself by issue and dispatch,
// and a lane child shipping with no carry record (`lane:dispatch` outside a run, or a run already
// ended) would otherwise read no events and relaunch without a cap.
//
// **Each kind of stop has its own cap** (joshuafolkken/kit#4707): a review stop (round 1 or round 2)
// and a mechanical one (gate, sync, commit, followup, conflict) are counted apart, so the review's
// back-and-forth never spends the relaunches a red CI run needs. The kind is read off the stop's text
// (`run-ship-stop-text.ts`); a text with no stage reads as mechanical.

// One dispatch's own stops in the measured week reached five once and four or fewer otherwise, so four
// relaunches leave a ship that converges alone and stop the one that does not.
const MAX_SHIP_STOP_RELAUNCHES = 4
const PARK_CAUSE = 'ship-stop cap'
const TIMEOUT_PARK_CAUSE = 'merge-wait timeout'
const CI_INFRA_PARK_CAUSE = 'CI infrastructure failure'
const NO_RUNS_PARK_CAUSE = 'no pull_request run'
const SAME_CHECKS_PARK_CAUSE = 'same red checks at the same head'
// The current stop and the one before it.
const PAIR = 2
const { CI_INFRA, NO_RUNS, SAME_CHECKS } = run_ship_stop_cause.CAUSE
const UNCAPPED_CAUSES: ReadonlySet<string> = new Set([CI_INFRA, NO_RUNS])
const { CHILD_LAUNCH, SHIP_STOP } = run_event_stream.EVENT_KIND
const STOP_KIND = { REVIEW: 'review', MECHANICAL: 'mechanical' } as const
const REVIEW_REASONS: ReadonlySet<string> = new Set([
	run_ship_stage.STAGE.REVIEW,
	run_ship_stage.STAGE.ROUND_TWO,
])

type StopKind = (typeof STOP_KIND)[keyof typeof STOP_KIND]

function kind_of(reason: string | undefined): StopKind {
	return reason !== undefined && REVIEW_REASONS.has(reason)
		? STOP_KIND.REVIEW
		: STOP_KIND.MECHANICAL
}

// A CI-infrastructure or no-runs stop spends no relaunch: it parks at once, and its resume is a re-run
// once CI recovers, which must not find the cap spent (joshuafolkken/kit#6848, #9360).
function is_capped_stop(text: string): boolean {
	const cause = run_ship_stop_text.cause_of(text)

	return cause === undefined || !UNCAPPED_CAUSES.has(cause)
}

function is_stop_of(event: RunEvent, kind: StopKind): boolean {
	if (event.kind !== SHIP_STOP || !is_capped_stop(event.text)) return false

	return kind_of(run_ship_stop_text.reason_of(event.text)) === kind
}

// The issue's own events since its last fresh dispatch.
function own_since_dispatch(events: ReadonlyArray<RunEvent>, issue: string): Array<RunEvent> {
	const own = events.filter((event) => run_event_scope.issue_named(event) === issue)
	const dispatched = own.findLastIndex((event) => event.kind === CHILD_LAUNCH)

	return own.slice(dispatched + 1)
}

function stops_since_dispatch(
	events: ReadonlyArray<RunEvent>,
	issue: string,
	kind: StopKind,
): number {
	return own_since_dispatch(events, issue).filter((event) => is_stop_of(event, kind)).length
}

// Whether the current stop — emitted before this is read — repeats the stop before it since the
// dispatch: a followup red on the same checks at the same head (joshuafolkken/kit#9738). The relaunch
// between them re-ran nothing in CI, so another one meets the same red; the first such stop still
// relaunches once, since the child may push a fix.
function is_repeat_of(events: ReadonlyArray<RunEvent>, issue: string): boolean {
	const stops = own_since_dispatch(events, issue).filter((event) => event.kind === SHIP_STOP)
	const [previous, current] = stops.slice(-PAIR).map((event) => event.signature)

	return current !== undefined && current === previous
}

async function is_repeated(issue: string): Promise<boolean> {
	return is_repeat_of(await run_event_stream_emit.all_events(), issue)
}

// `reason` is the current stop's; only the stops of its kind are counted.
async function is_over(issue: string, reason: string): Promise<boolean> {
	const events = await run_event_stream_emit.all_events()

	return stops_since_dispatch(events, issue, kind_of(reason)) > MAX_SHIP_STOP_RELAUNCHES
}

// Why the issue is parked: the comment's lead line, the park event's cause, and the warning's title and body.
interface ParkNotice {
	lead: string
	cause: string
	title: string
	body: string
}

// The stop being parked: its reason (the stage, or `conflict`) the comment names, the ship stop the
// park event records, and what a timed-out merge wait was still blocked on.
interface ParkedStop {
	reason: string
	stop: ParkStop
	blocked?: string | undefined
}

// `blocked` is what a timed-out merge wait was still blocked on (`run-ship-stop-cause.ts` →
// `blocked_cause_of`); it leads the comment and replaces the generic cause, so `run:board` names it.
function park_comment(issue: string, lead: string, blocked: string | undefined): string {
	return [
		lead,
		...(blocked === undefined ? [] : ['', `Cause: \`${blocked}\``]),
		'',
		run_ship_park_prose.next_step(issue),
	].join('\n')
}

// The label is what keeps the issue from being re-dispatched; without it the stop stays a plain stop,
// which `run:merge` books as an unanswered ship stop under its own outage cap.
// The park event keeps the ship stop beside its text (joshuafolkken/kit#6864), read back with
// `run_stalled.stop_of`; the text, which `run:board` reads, is unchanged.
// `cause` is the park event's: the block, else the notice's generic cause, unless the caller names one.
async function park_with(
	issue: string,
	notice: ParkNotice,
	parked: ParkedStop,
	cause = parked.blocked ?? notice.cause,
): Promise<boolean> {
	const { blocked, stop } = parked
	const comment = park_comment(issue, notice.lead, blocked)
	const is_parked = await run_stalled_park.apply(issue, comment, cause, { stop })

	if (!is_parked) return false

	await telegram_notify.warn({
		issue_title: `${notice.title} ${issue_cite.plain_for('telegram', issue)}`,
		body: notice.body,
		recovery: `Read pnpm josh ship --log ${issue}, then fix the cause and remove ${RUN_STALLED_LABEL} to offer it again.`,
	})

	return true
}

async function park(issue: string, parked: ParkedStop): Promise<boolean> {
	const { reason } = parked
	const prose = run_ship_park_prose.cap({
		reason,
		kind: kind_of(reason),
		relaunches: String(MAX_SHIP_STOP_RELAUNCHES),
	})

	return await park_with(
		issue,
		{ ...prose, cause: PARK_CAUSE, title: 'Ship stop cap reached' },
		parked,
	)
}

// A timed-out merge wait parks at once: a relaunch waits the same timeout on the same blocked merge
// (joshuafolkken/kit#5775).
async function park_timed_out(issue: string, parked: ParkedStop): Promise<boolean> {
	const prose = run_ship_park_prose.timed_out(parked.reason)

	return await park_with(
		issue,
		{ ...prose, cause: TIMEOUT_PARK_CAUSE, title: 'Merge wait timed out' },
		parked,
	)
}

// A followup whose CI-infrastructure reruns ran out parks at once: a relaunch meets the same outage, and
// a re-run once CI recovers resumes it (joshuafolkken/kit#6848).
async function park_ci_infra(issue: string, parked: ParkedStop): Promise<boolean> {
	const prose = run_ship_park_prose.ci_infra(parked.reason)

	return await park_with(
		issue,
		{ ...prose, cause: CI_INFRA_PARK_CAUSE, title: CI_INFRA_PARK_CAUSE },
		parked,
	)
}

// A head GitHub ran nothing for, even after `followup` pushed a new one, parks at once: a relaunch
// meets the same Actions (joshuafolkken/kit#9360).
async function park_no_runs(issue: string, parked: ParkedStop): Promise<boolean> {
	const prose = run_ship_park_prose.no_runs(parked.reason)

	return await park_with(
		issue,
		{ ...prose, cause: NO_RUNS_PARK_CAUSE, title: 'No pull_request run' },
		parked,
	)
}

// A followup red on the same checks at the same head as the stop before it parks at once
// (joshuafolkken/kit#9738).
async function park_same_checks(issue: string, parked: ParkedStop): Promise<boolean> {
	const prose = run_ship_park_prose.same_checks(parked.reason)

	return await park_with(
		issue,
		{ ...prose, cause: SAME_CHECKS_PARK_CAUSE, title: 'Same red checks' },
		parked,
	)
}

// A stop no lane child receives parks at once, whatever its cause: no relaunch exists to spend
// (joshuafolkken/kit#9308). Its event cause keeps the class ahead of any block, so no auto-retry reads
// the block alone and re-offers a handed-off run.
async function park_unattended(issue: string, parked: ParkedStop): Promise<boolean> {
	const prose = run_ship_park_prose.unattended(parked.reason, parked.stop.cause)
	const cause = run_stalled.unattended_ship_stop(parked.blocked).short

	return await park_with(issue, { ...prose, cause, title: 'Detached ship stopped' }, parked, cause)
}

// The park of a stop that parks at once (`run-ship-stop-cause.ts` → `parks_at_once`), by its cause.
async function park_at_once(issue: string, parked: ParkedStop): Promise<boolean> {
	if (parked.stop.cause === CI_INFRA) return await park_ci_infra(issue, parked)
	if (parked.stop.cause === NO_RUNS) return await park_no_runs(issue, parked)
	if (parked.stop.cause === SAME_CHECKS) return await park_same_checks(issue, parked)

	return await park_timed_out(issue, parked)
}

const run_ship_relaunch_cap = {
	MAX_SHIP_STOP_RELAUNCHES,
	STOP_KIND,
	is_over,
	is_repeat_of,
	is_repeated,
	kind_of,
	park,
	park_at_once,
	park_timed_out,
	park_unattended,
	stops_since_dispatch,
}

export { run_ship_relaunch_cap }
export type { ParkedStop }
