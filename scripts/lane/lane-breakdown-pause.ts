import { issue_human_stops_labelled } from '#scripts/issue/issue-human-stops-labelled'
import { RUN_MANUAL_LABEL } from '#scripts/issue/issue-labels'
import { run_event_stream, type RunEvent } from '#scripts/run/event/run-event-stream'
import { run_ship_stage } from '#scripts/run/ship/run-ship-stage'
import type { LaneSpan } from './lane-net-time'
import { lane_phase } from './lane-phase'
import { lane_stop_stats } from './lane-stop-stats'

// The stops a lane's time between ship stages went to (joshuafolkken/kit#5646): each `park` event of
// the lane — `run:merge`'s `#<N> waiting on #<M>` for a pause on a blocker, `#<N> parked (<reason>)`
// for a park — named where it fell, so the stretch it opened (the blocker filed, the pause, the
// resume and the re-ship) is attributed to it rather than left to the call kinds.

const { EVENT_KIND } = run_event_stream
const REPLAN_NOTE = 're-plan'
const RE_RUN_LEAD = 'ship ×'
const RE_RUN_TAIL = ' re-run'
const WAITING_LEAD = 'waiting on '
const PARKED_LEAD = 'parked'
// The row a park names (`park` + its reason).
const PARKED_PARK = 'park'
const LABELLED_PARK = `${PARKED_PARK} (`
// A park event names its child first, then what it parked on.
const PARK_TEXT = /^#(?<issue>[1-9]\d*) (?<rest>.*)$/u

// Who the pause waited on (joshuafolkken/kit#9608): a person — a bare park, which a person lifts, or a
// park on a label that waits on a person, `run:manual` among them (joshuafolkken/kit#9807) — or the
// mechanism — a blocker, a start date, a stall.
const PAUSE_KIND = { HUMAN: 'human decision', MECHANISM: 'mechanism' } as const

type PauseKind = (typeof PAUSE_KIND)[keyof typeof PAUSE_KIND]

// Where a park fell in the lane, the row it names, and who it waited on.
interface PauseMark {
	at_ms: number
	name: string
	kind: PauseKind
}

type Named = Pick<PauseMark, 'name' | 'kind'>

// `parked (<label>; …)` → `<label>`; '' for a bare park.
const PARK_LABEL = /^ \((?<label>[^);]+)/u

function is_person_label(label: string): boolean {
	return label === RUN_MANUAL_LABEL || issue_human_stops_labelled.labels().has(label)
}

function park_kind(reason: string): PauseKind {
	const label = PARK_LABEL.exec(reason)?.groups?.['label']

	if (label === undefined) return PAUSE_KIND.HUMAN

	return is_person_label(label) ? PAUSE_KIND.HUMAN : PAUSE_KIND.MECHANISM
}

// `pause for #5582` for a wait on blockers, `park (<reason>)` for a park, else no row.
function name_of(rest: string): Named | undefined {
	if (rest.startsWith(WAITING_LEAD)) {
		return { name: `pause for ${rest.slice(WAITING_LEAD.length)}`, kind: PAUSE_KIND.MECHANISM }
	}

	if (!rest.startsWith(PARKED_LEAD)) return undefined
	const reason = rest.slice(PARKED_LEAD.length)

	return { name: `${PARKED_PARK}${reason}`, kind: park_kind(reason) }
}

// What `issue`'s park event says it parked on, `undefined` for another lane's park.
function rest_of(event: RunEvent, issue: number): string | undefined {
	const groups = PARK_TEXT.exec(event.text)?.groups

	return Number(groups?.['issue']) === issue ? groups?.['rest'] : undefined
}

function mark_of(event: RunEvent, issue: number): ReadonlyArray<PauseMark> {
	const named = name_of(rest_of(event, issue) ?? '')

	return named === undefined ? [] : [{ at_ms: Date.parse(event.at), ...named }]
}

// A plan, or the lane turning to implement — after a pause, the lane re-planned.
function is_planning(event: RunEvent): boolean {
	return event.kind === EVENT_KIND.PLAN || lane_phase.is_implement_event(event)
}

// The ship runs counted so far, and the stages the last one started.
interface Runs {
	count: number
	started: ReadonlySet<string>
}

// A ship starts each stage once, so a stage started again opens the next run. No one stage marks a
// run's start — a resumed ship skips the stages it finished — nor does the stages' order, which
// starts gate and round-2 side by side.
function run_step(runs: Runs, stage: string): Runs {
	if (runs.count > 0 && !runs.started.has(stage)) {
		return { count: runs.count, started: new Set([...runs.started, stage]) }
	}

	return { count: runs.count + 1, started: new Set([stage]) }
}

function runs_of(events: ReadonlyArray<RunEvent>): number {
	const starts = events
		.filter((event) => event.kind === EVENT_KIND.SHIP_STAGE)
		.map((event) => run_ship_stage.words_of(event.text))
		.filter((words) => words.phase === run_ship_stage.PHASE.START)
	let runs: Runs = { count: 0, started: new Set() }

	for (const words of starts) runs = run_step(runs, words.stage)

	return runs.count
}

// What the lane redid after a pause (joshuafolkken/kit#5649): ` (re-plan, ship ×2 re-run)`, or ''.
function note_of(events: ReadonlyArray<RunEvent>): string {
	const runs = runs_of(events)
	const parts = [
		...(events.some((event) => is_planning(event)) ? [REPLAN_NOTE] : []),
		...(runs > 0 ? [`${RE_RUN_LEAD}${String(runs)}${RE_RUN_TAIL}`] : []),
	]

	return parts.length === 0 ? '' : ` (${parts.join(', ')})`
}

function between_of(events: ReadonlyArray<RunEvent>, span: LaneSpan): ReadonlyArray<RunEvent> {
	return events.filter((event) => {
		const at_ms = Date.parse(event.at)

		return at_ms > span.from_ms && at_ms <= span.to_ms
	})
}

// `park (run:stalled: session-unfinished)` → `run:stalled`: the label before its cause.
function label_head(name: string): string {
	return name.slice(LABELLED_PARK.length).replace(/\)$/u, '').replace(/: .*$/u, '')
}

// A bare park repeats any labelled park before it; a labelled one, only a park on the same label.
function repeats(name: string, previous: string | undefined): boolean {
	if (previous?.startsWith(LABELLED_PARK) !== true) return false

	if (name === PARKED_PARK) return true

	return name.startsWith(LABELLED_PARK) && label_head(name) === label_head(previous)
}

// `run:merge` writes `#<N> parked (<label>)` for a child carrying a park label (a bare `parked` where
// the label could not be read), so a park after a labelled one (a `run:stalled` park) with no child
// launch between is that same pause again.
function is_echo(
	mark: PauseMark,
	previous: PauseMark | undefined,
	lane: ReadonlyArray<RunEvent>,
): boolean {
	if (previous === undefined || !repeats(mark.name, previous.name)) return false
	const gap = between_of(lane, { from_ms: previous.at_ms, to_ms: mark.at_ms })

	return gap.every((event) => event.kind !== EVENT_KIND.CHILD_LAUNCH)
}

/** `issue`'s parks inside `span`, in the stream's order, each with what the lane redid after it. */
function of(events: ReadonlyArray<RunEvent>, issue: number, span: LaneSpan): Array<PauseMark> {
	const lane = events.filter((event) => lane_stop_stats.issue_of(event) === issue)
	const marks = events
		.filter((event) => event.kind === EVENT_KIND.PARK)
		.flatMap((event) => mark_of(event, issue))
		.filter((mark) => mark.at_ms >= span.from_ms && mark.at_ms <= span.to_ms)
		.filter((mark, index, all) => !is_echo(mark, all[index - 1], lane))

	return marks.map((mark, index) => {
		const after = { from_ms: mark.at_ms, to_ms: marks[index + 1]?.at_ms ?? span.to_ms }

		return { ...mark, name: `${mark.name}${note_of(between_of(lane, after))}` }
	})
}

// The park that fell inside `segment` — its first, when the lane paused twice in one stretch.
function in_segment(marks: ReadonlyArray<PauseMark>, segment: LaneSpan): PauseMark | undefined {
	return marks.find((mark) => mark.at_ms > segment.from_ms && mark.at_ms <= segment.to_ms)
}

const lane_breakdown_pause = { PAUSE_KIND, in_segment, is_planning, of }

export { lane_breakdown_pause }
export type { PauseKind, PauseMark }
