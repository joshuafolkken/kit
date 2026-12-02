import type { NamedPlan } from '#scripts/backlog/backlog-plan'
import { issue_cite } from '#scripts/issue/issue-cite'
import { issue_number_shape } from '#scripts/issue/issue-number-shape'
import { lane_paths } from '#scripts/lane/lane-paths'
import type { ProcessTable, TableRead } from '#scripts/lane/lane-process-table'
import { lane_single_hold } from '#scripts/lane/lane-single-hold'
import { lane_starting } from '#scripts/lane/lane-starting'
import { stamped_memo } from '#scripts/lib/stamped-memo'
import { run_carry } from '#scripts/run/carry/run-carry'
import { run_event_kind } from '#scripts/run/event/run-event-kind'
import { run_event_scope } from '#scripts/run/event/run-event-scope'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { run_hold, type HoldRead, type RunHold } from '#scripts/run/hold/run-hold'
import { run_hold_ended, type EndedHold } from '#scripts/run/hold/run-hold-ended'
import type { OperationSources } from './run-board-operation-read'
import { run_board_records } from './run-board-records'
import { run_board_ship_stop } from './run-board-ship-stop'
import { run_board_span, type BoardSpan } from './run-board-span'

// A single `fullrun #N` or `halfrun #N` has no carry record; the only record that says it is running
// here is this checkout's hold (`run-hold.ts`), so the board draws it from there — no store of its own
// (joshuafolkken/kit#6597). The hold marks a `fullrun` (`is_fullrun`) and a `prrun` (`is_prrun` beside
// it, joshuafolkken/kit#7724); `run:entry` claims a `halfrun` unmarked (`run-entry-children.ts`), so an
// unmarked numbered hold is one. A `prrun`'s record written before `is_prrun` existed reads as a `fullrun`.
// A stopped `halfrun` or `prrun` keeps its hold across a person's latency (`run_hold.is_stop_marked`), so
// the board draws it stopped under its own command until the next run takes the hold (joshuafolkken/kit#7710).
// Only those keep their hold: a handed-off run whose detached ship stopped is drawn from the ship's
// result instead (joshuafolkken/kit#9308).

const FULLRUN = 'fullrun'
const HALFRUN = 'halfrun'
const PRRUN = 'prrun'
const SINGLE_INVOCATION = /^(?<command>fullrun|halfrun|prrun) #(?<issue>\d+)$/u
// The launch the board reads a row's running state from, placed before every event of the run.
const LAUNCH_POSITION = 0

interface SingleRun {
	command: string
	issue: number
}

interface RootRun extends SingleRun {
	events: ReadonlyArray<RunEvent>
	// Set only on a run a stop ended: its start and its stop, which its row is drawn from.
	stopped?: EndedRoot | undefined
	// Set only on a run that has not claimed its lane.
	is_starting?: boolean | undefined
}

interface OpenLane {
	issue: string
	directory: string
}

interface EndedRoot extends SingleRun {
	started_ms: number
	ended_ms: number
}

// The single runs the board reads, at least one: the first is the one a board with no carried run draws.
type SingleSpans = readonly [BoardSpan, ...Array<BoardSpan>]

// The repository's shared git directory, resolved once per working directory: resolving it runs a `git`
// subprocess the redraw would wait on, as `run-board-read.ts`'s main work tree does. The root checkout's
// hold, the lanes' records and the ended runs are all keyed on it, so a board started in a linked
// worktree finds them where a worktree's own git directory would not (joshuafolkken/kit#9225).
const directories = stamped_memo.create<Promise<string | undefined>>()

// A held, numbered hold is a single run's, running or stopped.
function held_of(read: HoldRead): RunHold | undefined {
	if (read.kind !== 'held') return undefined

	return issue_number_shape.is_issue_number(read.hold.issue) ? read.hold : undefined
}

// The command a hold's or an ended record's marks name: a stop's own, else the claim's.
function command_of(
	mark: Pick<RunHold, 'is_fullrun' | 'is_prrun' | 'is_halfrun_stop' | 'prrun_stop_head'>,
): string {
	if (mark.is_halfrun_stop === true) return HALFRUN
	if (mark.is_prrun === true || mark.prrun_stop_head !== undefined) return PRRUN

	return mark.is_fullrun === true ? FULLRUN : HALFRUN
}

// A running run's span is open from its claim. A stopped run's ends at its stop, the record's
// `taken_at`, so its time stands still; a stop recorded before `started_at` was runs from it.
function times_of(hold: RunHold): Pick<BoardSpan, 'started_ms' | 'ended_ms'> | undefined {
	const taken_ms = run_event_scope.moment_of(hold.taken_at)

	if (taken_ms === undefined) return undefined
	if (!run_hold.is_stop_marked(hold)) return { started_ms: taken_ms, ended_ms: undefined }

	const started_ms = run_event_scope.moment_of(hold.started_at ?? hold.taken_at) ?? taken_ms

	return { started_ms, ended_ms: taken_ms }
}

function span_of(read: HoldRead): BoardSpan | undefined {
	const hold = held_of(read)
	const times = hold === undefined ? undefined : times_of(hold)

	if (hold === undefined || times === undefined) return undefined

	return {
		invocation: `${command_of(hold)} ${issue_cite.plain_for('program', hold.issue)}`,
		...times,
		...(hold.owner_transcript !== undefined && { transcript: hold.owner_transcript }),
	}
}

// A failed resolve is forgotten, so a `git` that timed out once is asked again on the next redraw, as
// `run-board-read.ts`'s main work tree is.
async function directory_here(): Promise<string | undefined> {
	try {
		return await directories.of(
			process.cwd(),
			stamped_memo.NO_STAMP,
			async () => await run_carry.repository_directory(),
		)
	} catch (error) {
		directories.keep(new Set())
		throw error
	}
}

// The lanes of this repository a run may be in; an ended lane holds none, so no ended record is read
// (joshuafolkken/kit#9348).
function open_lanes(directory: string): Array<OpenLane> {
	const root = lane_paths.lanes_root_of(process.cwd())

	return run_board_records
		.read_records(directory, 'open')
		.filter((record) => record.state !== 'ended')
		.map(({ issue }) => ({ issue, directory: lane_paths.lane_directory(root, issue) }))
}

// A handed-off run that has not claimed its lane, open from its process's start (joshuafolkken/kit#9263).
function starting_span(lane: OpenLane, rows: ProcessTable): BoardSpan | undefined {
	const run = lane_starting.run_of(lane, rows)

	if (run === undefined) return undefined

	return {
		invocation: `${run.keyword} ${issue_cite.plain_for('program', lane.issue)}`,
		started_ms: run.started_ms,
		ended_ms: undefined,
		is_starting: true,
	}
}

// A single run's hold on its lane, read from its own worktree's git directory (joshuafolkken/kit#7653,
// #8993), else the run starting there; a dispatched child's row is its `backlogrun`'s
// (`lane-single-hold.ts`). **The hold is read last**, so a claim made in between draws one normal row.
// A handed-off run whose detached ship stopped holds nothing; its ship's result draws it stopped
// (`run-board-ship-stop.ts`, joshuafolkken/kit#9308).
function lane_span(lane: OpenLane, repository: string, rows: ProcessTable): BoardSpan | undefined {
	const starting = starting_span(lane, rows)

	return (
		span_of(lane_single_hold.read(lane.directory)) ??
		starting ??
		run_board_ship_stop.span_of(lane, repository, rows)
	)
}

// The processes a starting run is found in, waited on only where a lane is unclaimed; none unread.
async function rows_for(
	lanes: ReadonlyArray<OpenLane>,
	table: TableRead | undefined,
): Promise<ProcessTable> {
	const has_unclaimed = lanes.some((lane) => lane_single_hold.is_unclaimed(lane.directory))

	return (has_unclaimed ? await table?.() : undefined) ?? []
}

// The single run `directory`'s own hold names, then the lanes'; `undefined` where none is.
async function spans_in(
	directory: string,
	table: TableRead | undefined,
): Promise<SingleSpans | undefined> {
	const lanes = open_lanes(directory)
	const rows = await rows_for(lanes, table)
	const own = span_of(run_hold.read_hold(run_hold.hold_path(directory)))
	const [first, ...rest] = [own, ...lanes.map((lane) => lane_span(lane, directory, rows))].filter(
		(span) => span !== undefined,
	)

	return first === undefined ? undefined : [first, ...rest]
}

// The single run held in this checkout, then every one a lane holds; `undefined` where none is. A
// lane's hold is its `backlogrun` child's, drawn as that run's row, so only outside a lane is a hold read
// beside the carry record — a `fullrun` in the root checkout beside a running `backlogrun`.
// `table` is the redraw's own `ps` snapshot; without one no run reads as starting.
async function spans_here(
	is_carried: boolean,
	table?: TableRead,
): Promise<SingleSpans | undefined> {
	if (is_carried && lane_paths.lane_issue_of(process.cwd()) !== undefined) return undefined

	const directory = await directory_here()

	return directory === undefined ? undefined : await spans_in(directory, table)
}

// A run the root checkout's merge released, as `run-hold-ended.ts` kept it; `undefined` where its
// record names no issue or no moment.
function ended_of(ended: EndedHold): EndedRoot | undefined {
	if (!issue_number_shape.is_issue_number(ended.issue)) return undefined

	const started_ms = run_event_scope.moment_of(ended.taken_at)
	const ended_ms = run_event_scope.moment_of(ended.ended_at)

	if (started_ms === undefined || ended_ms === undefined) return undefined

	return { command: command_of(ended), issue: Number(ended.issue), started_ms, ended_ms }
}

function is_inside(run: EndedRoot, span: BoardSpan): boolean {
	return run.ended_ms >= span.started_ms && run.ended_ms <= (span.ended_ms ?? Infinity)
}

// The released runs that ended inside `span`, which the board lists in `✅ done` (joshuafolkken/kit#7525).
function ended_in(records: ReadonlyArray<EndedHold>, span: BoardSpan): Array<EndedRoot> {
	return records
		.map((record) => ended_of(record))
		.filter((run): run is EndedRoot => run !== undefined && is_inside(run, span))
}

// This checkout's released single runs inside `span`; none in a lane, where no merge records one.
async function ended_here(span: BoardSpan): Promise<Array<EndedRoot>> {
	const directory = await directory_here()

	if (directory === undefined) return []

	return ended_in(run_hold_ended.read_ended(run_hold_ended.ended_path(directory)), span)
}

// The command and issue of a single run's invocation; `undefined` for any other run's.
function single_of(invocation: string): SingleRun | undefined {
	const { command, issue } = SINGLE_INVOCATION.exec(invocation)?.groups ?? {}

	if (command === undefined || issue === undefined) return undefined

	return { command, issue: Number(issue) }
}

// A single run covers its own issue alone; `undefined` for any other run's invocation.
function scope_of(invocation: string): NamedPlan | undefined {
	const single = single_of(invocation)

	return single === undefined ? undefined : { issues: [single.issue], only: true }
}

// A single run's issue is running from the hold on: the launch event its row's phase is read after
// (`run-board-status.ts`), which no lane dispatch wrote for it. Every other run's events stay as read.
function events_of(span: BoardSpan, events: ReadonlyArray<RunEvent>): ReadonlyArray<RunEvent> {
	const single = single_of(span.invocation)

	if (single === undefined) return events

	const launch: RunEvent = {
		pos: LAUNCH_POSITION,
		at: new Date(span.started_ms).toISOString(),
		kind: run_event_kind.EVENT_KIND.CHILD_LAUNCH,
		text: `${issue_cite.plain_for('program', single.issue)} ${single.command}`,
	}

	return [launch, ...events]
}

// The run's name the board's header draws; `undefined` for a `backlogrun`, the header's own.
function name_of(invocation: string): string | undefined {
	return single_of(invocation)?.command
}

// A single run a stop ended — the only single run whose span ends; `undefined` for any other span.
function stopped_of(span: BoardSpan): EndedRoot | undefined {
	const single = single_of(span.invocation)

	if (single === undefined || span.ended_ms === undefined) return undefined

	return { ...single, started_ms: span.started_ms, ended_ms: span.ended_ms }
}

// The issue of a single run that has not claimed its lane; `undefined` for any other span.
function starting_of(span: BoardSpan): number | undefined {
	return span.is_starting === true ? single_of(span.invocation)?.issue : undefined
}

// The root checkout's single run beside a carried run, with its own span's events its row's phase is
// read from (joshuafolkken/kit#7524).
function root_of(span: BoardSpan, events: ReadonlyArray<RunEvent>): RootRun | undefined {
	const single = single_of(span.invocation)

	if (single === undefined) return undefined

	const spanned = events_of(span, run_board_span.events_of(events, span))

	return {
		...single,
		events: spanned,
		stopped: stopped_of(span),
		...(span.is_starting === true && { is_starting: true }),
	}
}

// A running single run's session, read for its operations as a lane's dispatch log is, so the header's
// newest and its row's cell weigh it with the lanes' (joshuafolkken/kit#8482); none for any other span.
function sources_of(span: BoardSpan): OperationSources['lanes'] {
	const single = single_of(span.invocation)
	const log = span.ended_ms === undefined ? span.transcript : undefined

	if (single === undefined || log === undefined) return []

	return [{ issue: String(single.issue), log, root: process.cwd() }]
}

const run_board_single = {
	ended_here,
	ended_in,
	events_of,
	name_of,
	root_of,
	scope_of,
	sources_of,
	span_of,
	spans_here,
	starting_of,
	stopped_of,
}

export { run_board_single }
export type { EndedRoot, RootRun, SingleSpans }
