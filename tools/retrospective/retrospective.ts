import { cost_unpriced } from '#scripts/cost-runtime/cost-unpriced'
import { figure_format } from '#scripts/lib/figure-format'
import { MS_PER_MINUTE } from '#scripts/lib/timeouts'
import type { CategoryCount } from '#scripts/review/review-finding-ledger'
import { run_event_scope, type EventScope } from '#scripts/run/event/run-event-scope'
import { run_event_stream, type RunEvent } from '#scripts/run/event/run-event-stream'
import { run_ship_stop_text } from '#scripts/run/ship/run-ship-stop-text'
import type { RunCostReport } from '#tools/cost/cost-run-report'
import type { RoleTotals } from '#tools/cost/cost-run-roles'
import { guard_friction, type GuardRow, type SessionTranscript } from './guard-friction'
import { investigation_payback } from './investigation-payback'
import { retrospective_picks } from './retrospective-picks'

// The composition half of `josh retrospective` — the end-of-run retrospective's aggregation.
// A run that drains its backlog has spent time and money that nobody reads;
// this folds the four measurements that already exist — the run tree's cost and time
// (`cost-run-report.ts`), the recurring review findings (`review-finding-ledger.ts`), the observation
// ledger and the run's own event stream — into one digest, so the retrospective step has something to
// weigh. It adds no new measurement, per the observation-filing rule against readerless numbers; every
// input here is read from a command that was already keeping it. The run's transcripts are the one
// input read for this digest alone — the guard refusals and Stop re-entries no other command tallied,
// counted by `guard-friction.ts` and `investigation-payback.ts`.
//
// **It is a pure function of the four inputs.** The gathering — loading the run tree, reading the
// ledger, opening the stream — is the CLI's; this shapes what they return and nothing else, so the
// digest is unit-tested against fixed inputs rather than against a live store.

const PERCENT = 100
// A role whose share of the run's wall clock runs this far ahead of its share of the cost is time the
// run spent waiting rather than working — the disparity the retrospective exists to surface (the wake
// role in the baseline sat at 52% of the time for 25% of the cost, a gap of 0.27).
const WAITING_GAP = 0.2

// The friction each event kind marks — a place the run did not run straight through — counted back
// over the whole run. A plan, a child launch, a merge and a PR opening are the run working as intended,
// so they are not friction and are left out.
const FRICTION_KINDS = ['park', 'outage', 'cut', 'review-round'] as const

interface RetrospectiveInputs {
	cost: RunCostReport | undefined
	findings: ReadonlyArray<CategoryCount>
	zero_rounds: number
	// The observation ledger's entry lines, already filtered to entries by the caller.
	observations: ReadonlyArray<string>
	events: ReadonlyArray<RunEvent>
	// Which invocation the friction count covers. The stream is the repository's
	// event log, not this run's, so a digest handed the whole of it would report a previous invocation's
	// cut and park as this run's friction — the very numbers the retrospective weighs to file improvement
	// issues. The scope is `run-event-scope.ts`'s, shared with `run:report` and `run:step`.
	scope: EventScope
	// The selected run's sessions with their parsed transcripts.
	sessions: ReadonlyArray<SessionTranscript>
	// `josh cost:audit`'s summary line — the trend across runs this run sits in — and, on a
	// regression, the filing line `retrospective.md` acts on.
	audit_summary: string
	// `defect:report --since`'s digest for the last week — origin-line coverage and the
	// highest-rate areas — or no lines when GitHub could not be read, which leaves the section out.
	defects: ReadonlyArray<string>
}

const CLOSING =
	'Weigh the picks against retrospective.md: file each top pick that passes the depth test with its issue:file line, and stack the rest in the observation ledger.'

function minutes(ms: number): string {
	return String(Math.round(ms / MS_PER_MINUTE))
}

function percent(share: number): string {
	return `${String(Math.round(share * PERCENT))}%`
}

// A role's time share running ahead of its cost share is the run waiting rather than working, so it is
// called out (and ranked as a pick); a role that pays its way carries no note.
function is_waiting_heavy(role: RoleTotals): boolean {
	return role.elapsed_share - role.cost_share >= WAITING_GAP
}

function waiting_note(role: RoleTotals): string {
	return is_waiting_heavy(role) ? ' — waiting-heavy' : ''
}

function role_line(role: RoleTotals): string {
	const spent = `${percent(role.cost_share)} cost, ${percent(role.elapsed_share)} time`

	return `  ${role.role}: ${spent}${waiting_note(role)}`
}

function cost_lines(cost: RunCostReport | undefined): Array<string> {
	if (cost === undefined) return ['Run cost & time: no run transcripts found']

	const totals = `${String(cost.session_count)} session(s), ${minutes(cost.total_elapsed_ms)} min, ${figure_format.format_usd(cost.total_usd)}`

	return [`Run cost & time: ${totals}`, ...cost.roles.map((role) => role_line(role))]
}

function findings_lines(
	findings: ReadonlyArray<CategoryCount>,
	zero_rounds: number,
): Array<string> {
	const denominator = `${String(zero_rounds)} zero-finding round(s)`

	if (findings.length === 0) return [`Review findings: none recorded (${denominator})`]

	const body = findings.map((entry) => `  ${entry.category}: ${String(entry.count)}`)

	return [`Review findings (${denominator}):`, ...body]
}

function observation_lines(observations: ReadonlyArray<string>): Array<string> {
	return [`Observation ledger: ${String(observations.length)} entry(ies) held`]
}

function friction_count(events: ReadonlyArray<RunEvent>, kind: string): number {
	return events.filter((event) => event.kind === kind).length
}

// This invocation's friction, counted over its own events only. An undetermined scope falls to an empty
// list rather than the whole stream: counting every invocation's friction as this
// run's is the defect, so the safe fall is to attribute nothing that cannot be attributed.
function friction_lines(events: ReadonlyArray<RunEvent>, scope: EventScope): Array<string> {
	const scoped = run_event_scope.scoped_events(events, scope) ?? []
	const counts = FRICTION_KINDS.map((kind) => `${kind} ${String(friction_count(scoped, kind))}`)

	return [`Run events: ${counts.join(', ')}`]
}

function stop_reasons(events: ReadonlyArray<RunEvent>): Array<string> {
	return events
		.filter((event) => event.kind === run_event_stream.EVENT_KIND.SHIP_STOP)
		.map((event) => run_ship_stop_text.reason_of(event.text))
		.filter((reason) => reason !== undefined)
}

// Each reason's count, in the order the run first stopped there.
function tally(reasons: ReadonlyArray<string>): Map<string, number> {
	const counts = new Map<string, number>()

	for (const reason of reasons) counts.set(reason, (counts.get(reason) ?? 0) + 1)

	return counts
}

// Where this invocation's `josh ship` supervisors stopped, by stage — the count
// that otherwise took a hand tally of resume prompts. Scoped exactly as the friction count is.
function ship_stop_counts(events: ReadonlyArray<RunEvent>, scope: EventScope): Map<string, number> {
	return tally(stop_reasons(run_event_scope.scoped_events(events, scope) ?? []))
}

function ship_stop_lines(counts: ReadonlyMap<string, number>): Array<string> {
	if (counts.size === 0) return ['Ship stops: none']

	const body = [...counts].map(([reason, count]) => `${reason} ${String(count)}`)

	return [`Ship stops: ${body.join(', ')}`]
}

// The measurements the sections already print, handed to the ranking rather than measured again.
function pick_lines(inputs: RetrospectiveInputs, guards: ReadonlyArray<GuardRow>): Array<string> {
	return retrospective_picks.report_lines({
		audit_summary: inputs.audit_summary,
		guards,
		waiting: inputs.cost?.roles.filter((role) => is_waiting_heavy(role)) ?? [],
		findings: inputs.findings,
		ship_stops: ship_stop_counts(inputs.events, inputs.scope),
	})
}

// One line for the digest: the run's cost, the guard friction and the investigation payback all price
// these same sessions.
function unpriced_lines(sessions: ReadonlyArray<SessionTranscript>): Array<string> {
	return cost_unpriced.lines(
		cost_unpriced.unpriced_of(sessions.flatMap((session) => [...session.node.records])),
	)
}

// The four sections in a fixed order, separated by blank lines, then the ranked picks and the pointer
// that hands the depth test to `retrospective.md`.
function compose(inputs: RetrospectiveInputs): string {
	const guards = guard_friction.guard_rows(inputs.sessions)

	return [
		...cost_lines(inputs.cost),
		...unpriced_lines(inputs.sessions),
		inputs.audit_summary,
		'',
		...findings_lines(inputs.findings, inputs.zero_rounds),
		'',
		...observation_lines(inputs.observations),
		'',
		...(inputs.defects.length === 0 ? [] : [...inputs.defects, '']),
		...friction_lines(inputs.events, inputs.scope),
		...ship_stop_lines(ship_stop_counts(inputs.events, inputs.scope)),
		'',
		...guard_friction.report_lines(guards),
		...investigation_payback.report_lines(inputs.sessions),
		'',
		...pick_lines(inputs, guards),
		'',
		CLOSING,
	].join('\n')
}

const retrospective = { CLOSING, compose }

export type { RetrospectiveInputs }
export { retrospective }
