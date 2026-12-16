import { repository_lock } from '#scripts/git/repository-lock'
import { durable_state } from '#scripts/josh/durable-state'
import { stamp_file } from '#scripts/josh/stamp-file'
import { json_value } from '#scripts/lib/json-value'
import { run_ship_stage } from '#scripts/run/ship/run-ship-stage'
import { z } from 'zod'
import { run_event_kind, type EventKind } from './run-event-kind'
import { run_event_stage } from './run-event-stage'

// The run's append-only, ordered event stream — the surface a reader who was away rebuilds the run's
// recent shape from. The report clock (`run-progress-clock.ts`) keeps only the
// *last* heartbeat, and its `.log` sibling keeps only heartbeat *lines* with no position; neither lets
// a woken reader ask "everything since the position I last read". This does.
//
// **The stream is keyed to the run's identity, not the work tree.** `run-carry.ts` keys the invocation's
// budget on the common git directory every lane of one repository shares, because one invocation opens
// lanes each with a work tree of its own; the same is true here — the parent session, a cut successor
// and every lane child are one run and append to one stream — so the emit side (`run-event-stream-emit.ts`)
// resolves the same key. This module stays pure: it is handed the resolved `target`, exactly as
// `run-progress-clock.ts`'s writers are.
//
// **Positions are stored, never renumbered.** Each event carries an explicit `pos` — the previous
// maximum plus one — so a reader holding position P still reads "everything after P" after the bound has
// dropped older events. Renumbering on compaction would silently shift a reader past unseen events.
//
// **The write is best-effort by contract, and the safety lives on the emit side.** The reporting path
// must never fail the work it reports on, so `run-event-stream-emit.ts` wraps
// every append in a swallow; this module is free to throw on a genuinely broken write.

const EVENT_PREFIX = durable_state.PREFIX.EVENTS
// `.jsonl` rather than `.json`: the file is one JSON event per line, appended to, and the suffix tells
// every reader — a person, an editor — that it is a line stream rather than a single document, the same
// distinction the ambient `.log` draws.
const EVENT_SUFFIX = '.jsonl'
// A week of a busy run's events, so `josh lane:stats --period 7` reads the parks that end a stop's wait
// and `run:board` keeps every ship stage (joshuafolkken/kit#3997). The cap retains enough history
// to inspect a long run while preventing unbounded growth; past it the oldest events roll off.
const EVENT_CAP = 15_000
const FIRST_POSITION = 0
const POSITION_INCREMENT = 1
const LINE_SEPARATOR = '\n'
const WORD_SEPARATOR = ' '
// `#<N> <stage> <phase>` carries the phase third.
const STAGE_PHASE_INDEX = 2
// The lock sits beside the stream it guards, so every writer of one stream contends for one record.
const LOCK_SUFFIX = '.lock'
// An append holds the lock for one read and one rename; a wait this long means a holder is stuck.
const LOCK_WAIT_MS = 5000

// The kinds the stream carries (`run-event-kind.ts`), apart from its I/O.
const { DISPOSABLE_KINDS, EVENT_KIND, EVENT_KINDS, TRACE_KINDS } = run_event_kind

const event_schema = z.object({
	pos: z.number(),
	at: z.string(),
	kind: z.string(),
	text: z.string(),
	// The child's time on a lane, recorded once by the writer of an ending (joshuafolkken/kit#4481), so a
	// reader never has to find its launch again. An event written before it has none. A `sleep` event
	// carries the sleep's length here. An ending's time is net of the host's stops (`lane-host-gaps.ts`).
	elapsed_ms: z.number().optional(),
	// The host's stops an ending took out of `elapsed_ms` (joshuafolkken/kit#7866); none on an ending
	// written before it, whose `elapsed_ms` still holds them.
	excluded_ms: z.number().optional(),
	// The ship stop a park was taken at — its stage and `Cause` class (joshuafolkken/kit#6864) — so a
	// reader re-dispatching the park reads them without parsing text. Free strings: an event a later
	// version wrote with a new class still parses. A park written before it, or no ship's, has none —
	// as does one a lane on older code rewrote, since its schema drops the key, so none is a normal read.
	stop: z.object({ stage: z.string(), cause: z.string() }).optional(),
	// A followup check stop's head commit and failed checks (joshuafolkken/kit#9738), so the next stop
	// tells a repeat no relaunch changes from a new red.
	signature: z.string().optional(),
})

type RunEvent = z.infer<typeof event_schema>

interface AppendResult {
	appended: boolean
	position: number
}

interface StreamRead {
	events: ReadonlyArray<RunEvent>
	next_position: number
}

// A kind the enumeration names, and nothing else. The predicate is what `append` asks before it writes,
// so an event outside the enumeration is never appended.
function is_event_kind(value: string): value is EventKind {
	return EVENT_KINDS.includes(value)
}

// The stream's path, keyed on the run's identity the caller resolved. `.jsonl` so the append surface is
// named for what it is.
function target_of(repository: string): string {
	return durable_state.path(EVENT_PREFIX, repository, EVENT_SUFFIX)
}

function is_present(event: RunEvent | undefined): event is RunEvent {
	return event !== undefined
}

// A malformed line reads as no event rather than throwing, so one truncated append — a write that lost a
// race — never makes the whole stream unreadable.
function parse_line(line: string): RunEvent | undefined {
	return event_schema.safeParse(json_value.parse_or_undefined(line)).data
}

// Every line of `raw` that parses, oldest first, whatever its kind.
function lines_of(raw: string): ReadonlyArray<RunEvent> {
	return raw
		.split(LINE_SEPARATOR)
		.map((line) => line.trim())
		.filter((line) => line.length > 0)
		.map((line) => parse_line(line))
		.filter(is_present)
}

// The events of `raw`, oldest first. A line whose kind the enumeration no longer names — one a
// previous version wrote — reads as no event, so no reader takes it for a position or for the run's
// newest activity. Pure per line, so the incremental reader (`run-event-tail.ts`) parses only the
// appended text with it and still agrees with a whole read.
function events_of_text(raw: string): ReadonlyArray<RunEvent> {
	return lines_of(raw).filter((event) => is_event_kind(event.kind))
}

// Every line on the stream that parses, oldest first, whatever its kind. An absent or unreadable file
// is an empty stream, the same fail-quiet direction `stamp_file.read_stamp_text` takes for a planted or
// unowned file. A required read refuses that unknown history instead of treating it as empty.
function read_lines(target: string, is_required = false): ReadonlyArray<RunEvent> {
	const raw = stamp_file.read_stamp_text(target)

	if (raw === undefined && is_required) throw new Error('Could not read the run event stream.')
	if (raw === undefined) return []

	return lines_of(raw)
}

// Every event on the stream, oldest first.
function read_events(target: string, is_required = false): ReadonlyArray<RunEvent> {
	return read_lines(target, is_required).filter((event) => is_event_kind(event.kind))
}

function last_position(events: ReadonlyArray<RunEvent>): number {
	return events[events.length - POSITION_INCREMENT]?.pos ?? FIRST_POSITION
}

// The issue a ship-stage or a `pr-checks` line names — `#<N> …` carries it first.
function issue_of(event: RunEvent): string {
	return event.text.split(WORD_SEPARATOR)[FIRST_POSITION] ?? ''
}

// Each issue's newest line of one kind: the ship-stage the board reads its furthest phase from, and the
// `pr-checks` it draws a followup row's end from.
function newest_by_issue(events: ReadonlyArray<RunEvent>, kind: string): ReadonlySet<RunEvent> {
	const newest = new Map<string, RunEvent>()

	for (const event of events) {
		if (event.kind === kind) newest.set(issue_of(event), event)
	}

	return new Set(newest.values())
}

// A ship-stage that starts its stage — the line `run:board` draws a phase from. A `done`, a `failed` and
// a passed-over stage draw none.
function is_stage_start(event: RunEvent): boolean {
	if (event.kind !== EVENT_KIND.SHIP_STAGE) return false

	return event.text.split(WORD_SEPARATOR)[STAGE_PHASE_INDEX] === run_ship_stage.PHASE.START
}

// The disposable lines the bound never drops: each issue's newest ship-stage and `pr-checks` and the
// run's newest `setup` stage, the ones `run:board` draws from now.
function drawn_lines(events: ReadonlyArray<RunEvent>): ReadonlySet<RunEvent> {
	const setup = events.findLast((event) => event.kind === EVENT_KIND.SETUP)

	return new Set([
		...newest_by_issue(events, EVENT_KIND.SHIP_STAGE),
		...newest_by_issue(events, EVENT_KIND.PR_CHECKS),
		...(setup === undefined ? [] : [setup]),
	])
}

// A `setup` line that opens a lane — the line `lane:stats` measures a yielded Issue's offer wait from.
function is_opening(event: RunEvent): boolean {
	if (event.kind !== EVENT_KIND.SETUP) return false

	return event.text.startsWith(run_event_stage.LANE_STAGE.OPENING)
}

// The lines the bound may drop, in the order it drops them: the ones that draw nothing first, then the
// ones `run:board` draws from, then the lane openings, each group oldest first.
function droppable(events: ReadonlyArray<RunEvent>): ReadonlyArray<RunEvent> {
	const kept = drawn_lines(events)
	const disposable = events.filter((event) => DISPOSABLE_KINDS.has(event.kind) && !kept.has(event))
	const ordinary = disposable.filter((event) => !is_opening(event))

	return [
		...ordinary.filter((event) => !is_stage_start(event)),
		...ordinary.filter((event) => is_stage_start(event)),
		...disposable.filter((event) => is_opening(event)),
	]
}

// The bounded stream serialized back to JSONL. The newest `EVENT_CAP` are kept and the oldest roll off;
// each survivor keeps its original `pos`, so the bound never renumbers a position a reader is holding.
// The stream held to `EVENT_CAP`, dropping the oldest trace events before any position: a trace says
// only that the run was alive, so it is the first to go, and a long run's trace lines never push its
// cuts off. Only a stream of positions alone rolls them off.
//
// **Each issue's newest ship-stage is not disposable**: it is the only record `run:board` draws a lane's
// review-and-later phase from, and on a stream full of positions it would otherwise roll off in its own
// append. **The newest `setup` stage is kept for the same reason**: it is the stage `run:board` draws
// while the run stands at it, and a run that starts on a full stream would otherwise show none.
//
// **A ship-stage `start` outlasts the other disposable lines**: each one is a phase on the lane's track,
// so it is kept past the `done` lines and the heartbeats. **A lane opening outlasts them all**: a yielded
// Issue's offer wait is measured from it, and a week of setup lines otherwise rolled it off before the
// window `lane:stats` reads (joshuafolkken/kit#9499). The cap still holds: once only positions and
// openings are left, the oldest lines roll off as before.
//
// **The kept line carries the history**: on a stream the positions fill, every append still rolls off
// the issue's previous stage line, so the newest one lists every stage its
// attempt has started (`run-ship-stage.ts` → `event_text`) and the track is redrawn from it alone.
function bounded(events: ReadonlyArray<RunEvent>): ReadonlyArray<RunEvent> {
	const excess = events.length - EVENT_CAP

	if (excess <= 0) return events

	const dropped = new Set(droppable(events).slice(0, excess))

	return events.filter((event) => !dropped.has(event)).slice(-EVENT_CAP)
}

function serialize(events: ReadonlyArray<RunEvent>): string {
	return `${events.map((event) => JSON.stringify(event)).join(LINE_SEPARATOR)}${LINE_SEPARATOR}`
}

// The read-modify-write, run only while the stream's lock is held. `replace_text_stamp` publishes the
// rewrite with a rename, so a reader never sees the stream absent or half-written. The position counts
// on from every line the file holds, so a line of a retired kind — dropped by this rewrite — never
// hands its position to a new event.
function append_held(target: string, event: Omit<RunEvent, 'pos'>): number {
	const position = last_position(read_lines(target)) + POSITION_INCREMENT
	const events = bounded([...read_events(target), { pos: position, ...event }])

	stamp_file.replace_text_stamp(target, serialize(events))

	return position
}

/**
 * Append one event, or refuse a kind the enumeration does not name.
 *
 * The position is the previous maximum plus one — monotonic across session cuts because the stream is
 * keyed to the run's identity rather than a session. **The read and the rewrite are one step under a
 * per-stream lock**: the parent, a cut successor and every lane child append to one stream, and an
 * unlocked read-then-rewrite would lose one writer's event to another's. A lock still
 * held after the wait is reported on stderr and thrown, which the best-effort emit side swallows.
 */
function append_event(target: string, event: Omit<RunEvent, 'pos'>): AppendResult {
	if (!is_event_kind(event.kind)) return { appended: false, position: FIRST_POSITION }

	const lock = `${target}${LOCK_SUFFIX}`
	const position = repository_lock.with_lock_sync(
		() => append_held(target, event),
		lock,
		LOCK_WAIT_MS,
	)

	if (position === undefined) {
		const message = `run event stream: gave up waiting for the lock at ${lock}`

		process.stderr.write(`${message}\n`)
		throw new Error(message)
	}

	return { appended: true, position }
}

// `append_event` for an event that records nothing beyond its kind, text and instant.
function append(target: string, kind: string, text: string, at: string): AppendResult {
	return append_event(target, { at, kind, text })
}

/**
 * Every event after `position`, in order, and the position a reader passes back next time.
 *
 * `next_position` is the stream's current maximum, so a reader who reads, acts, and later asks again
 * from it gets exactly the events appended in between — the "everything since I last read" a woken
 * reader needs.
 */
function read_from(target: string, position: number): StreamRead {
	const events = read_events(target)

	return {
		events: events.filter((event) => event.pos > position),
		next_position: last_position(events),
	}
}

// The degenerate single-event read the "last line" consumers use: the newest positional event, or
// `undefined` for a stream with none. Trace events are skipped, so the answer stays the run's position
// however many stage lines follow it.
function read_last(target: string): RunEvent | undefined {
	return read_events(target).findLast((event) => !TRACE_KINDS.has(event.kind))
}

// The events after the newest `reset_kind` — all of them, before the first one.
function since(events: ReadonlyArray<RunEvent>, reset_kind: string): ReadonlyArray<RunEvent> {
	const reset_at = events.findLastIndex((event) => event.kind === reset_kind)

	return events.slice(reset_at + POSITION_INCREMENT)
}

// Whether `kind` is already on the stream after the newest `reset_kind` — or anywhere, before the first
// one. The episode test for a marker whose episode ends only when something specific happens rather than
// when any other event lands: a stall ends at a dispatch, and the merges, parks
// and heartbeats every parallel lane appends in between must not read as a fresh stall.
function has_since(events: ReadonlyArray<RunEvent>, kind: string, reset_kind: string): boolean {
	return since(events, reset_kind).some((event) => event.kind === kind)
}

// One event as the line a reader relays. The follow reader and the degenerate
// `run:wake --list` both present events to a person, so the "what an event reads as" lives here, beside
// the enumeration it names, rather than being spelled twice at the two call sites. `at`, `kind` and
// `text` are joined with a separator no field carries, so the three stay legible in one line.
const FIELD_SEPARATOR = ' · '

function format_event(event: RunEvent): string {
	return [event.at, event.kind, event.text].join(FIELD_SEPARATOR)
}

const run_event_stream = {
	EVENT_CAP,
	EVENT_KIND,
	EVENT_KINDS,
	TRACE_KINDS,
	append,
	append_event,
	events_of_text,
	format_event,
	has_since,
	is_stage_start,
	read_events,
	read_from,
	read_last,
	since,
	target_of,
}

export type { AppendResult, RunEvent, StreamRead }
export { run_event_stream }

export { type EventKind } from './run-event-kind'
