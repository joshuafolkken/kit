import { auto_ok_author } from '#scripts/auto-ok/auto-ok-author'
import { auto_ok_cli } from '#scripts/auto-ok/auto-ok-cli'
import { git_followup_pending } from '#scripts/followup/git-followup-pending'
import type { OpenIssueData } from '#scripts/git/git-schemas'
import { issue_cite } from '#scripts/issue/issue-cite'
import { issue_human_stops, type HumanStop } from '#scripts/issue/issue-human-stops'
import { has_any_label, RUN_STALLED_LABEL } from '#scripts/issue/issue-labels'
import { issue_not_before } from '#scripts/issue/issue-not-before'
import { telegram_notify } from '#scripts/notify/telegram-notify'
import { release_plan } from '#scripts/release/release-plan'
import { run_event_stream } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import type { DrivePorts, DriveState, OfferRead, PassResult } from './backlog-drive'
import { backlog_drive_idle_words, type IdleWords } from './backlog-drive-idle-words'
import { backlog_ready } from './backlog-ready'

// The one notification an idle backlogrun sends (joshuafolkken/kit#4015): a watch with no child running
// is where a person's hand is wanted — a parked issue to decide, a dated one to wait out, or the next run
// to start. A stall was notified instead and reached nobody with anything to do, since the next dispatch
// resolved it; this fires only once nothing is left for the loop itself to do.
//
// **Once per idle episode**: the loop asks every offer interval while it watches, so the marker on the stream
// (`emit_once_since_with`, reset by a `child-launch`) holds every repeat back, and the pool is read only
// for an episode that is new.
//
// **The stream keeps English, the sent body the session language**: each notice is composed from one
// reading twice — the English words onto the stream, the session's words into Telegram
// (`backlog-drive-idle-words.ts`).

const WATCH_VERDICT = 'watch'
const BLOCKED_ANSWER = 'blocked'
const IDLE_RECOVERY =
	'Act on each issue under its heading, fix and release the stalled ones, or start the next run with `backlogrun`.'
const SHORTFALL_RECOVERY =
	'Opt more issues in with `auto-ok`, or decide the parked ones `pnpm josh run:board --chat` lists.'

// Past this age the oldest unreleased merge earns a line in the notice (joshuafolkken/kit#9499): a
// release is a person's hand too, and an idle backlogrun is when one is free to give it.
const RELEASE_AGE_LIMIT_MS = 86_400_000

interface IdlePorts {
	read_issues: () => Promise<ReadonlyArray<OpenIssueData> | undefined>
	// The oldest unreleased merge's age in ms, `undefined` when none waits or the read failed.
	read_release_age: () => Promise<number | undefined>
	// Appends the reading's English text once per episode; the reading it appended, else `undefined`.
	emit: (read: () => Promise<IdleReading>) => Promise<IdleReading | undefined>
	send: (body: string) => Promise<boolean>
	now_ms: () => number
}

interface IdleReading {
	merged: number
	// The `auto-ok` pool, or `undefined` when it could not be read.
	issues: ReadonlyArray<OpenIssueData> | undefined
	now_ms: number
	release_age_ms?: number | undefined
}

// Idle is any watch with nothing in flight, not only the drain: a watch over parked or dated issues
// alone waits on a person just the same. A `blocked` watch is not: with nothing in flight it is only a
// transient `retry`, which says nothing about whether work is left to dispatch.
function is_watch(read: OfferRead): boolean {
	return read.answer !== BLOCKED_ANSWER && read.verdict === WATCH_VERDICT
}

// Only these answers say no issue is ready; a watch draining a run that is ending (`--max` reached,
// idle expired) still has `candidates`, and an `unreadable` listing says nothing either way.
const NOTHING_READY_ANSWERS: ReadonlySet<string | undefined> = new Set(['exhausted', 'parked'])

// A watch with a child still running and nothing ready is the shortfall (joshuafolkken/kit#8332): a
// free lane waits on a person to supply work — the idle notice says the same once nothing runs, so the
// two never fire on one pass.
async function notice_running(
	state: DriveState,
	read: OfferRead,
	ports: Pick<DrivePorts, 'shortfall'>,
): Promise<void> {
	if (NOTHING_READY_ANSWERS.has(read.answer)) await ports.shortfall(state)
}

async function notice_watch(
	state: DriveState,
	read: OfferRead,
	ports: Pick<DrivePorts, 'idle' | 'shortfall'>,
): Promise<void> {
	await (state.in_flight.length === 0 ? ports.idle(state) : notice_running(state, read, ports))
}

async function noticed(
	result: PassResult,
	read: OfferRead,
	ports: Pick<DrivePorts, 'idle' | 'parks' | 'shortfall'>,
): Promise<PassResult> {
	// Only a watch keeps the drive running: a `stop` pass ends it, so a park decided there would be
	// requeued with no loop left to launch it.
	if (read.verdict === WATCH_VERDICT) await ports.parks(result.state)
	if (is_watch(read)) await notice_watch(result.state, read, ports)

	return result
}

function cited(issue: OpenIssueData, suffix = ''): string {
	return `- ${issue_cite.plain_for('telegram', issue.number)} ${issue.title}${suffix}`
}

// The cited issues carrying one label. A person's stops and `run:stalled` are listed apart: one asks
// a person, the other for a mechanical fix (`issue-labels.ts`).
function labelled_lines(issues: ReadonlyArray<OpenIssueData>, label: string): Array<string> {
	return issues
		.filter((issue) => has_any_label(issue.labels, new Set([label])))
		.map((issue) => cited(issue))
}

// `backlog:next` holds these for a person exactly as it does a parked one (joshuafolkken/kit#4633).
function untrusted_lines(issues: ReadonlyArray<OpenIssueData>): Array<string> {
	return issues
		.filter((issue) => !auto_ok_author.is_author_trusted(issue))
		.map((issue) => cited(issue))
}

function dated_lines(
	issues: ReadonlyArray<OpenIssueData>,
	now_ms: number,
	words: IdleWords,
): Array<string> {
	const lines: Array<string> = []

	for (const issue of issues) {
		const reason = issue_not_before.waiting_reason(issue.body, now_ms, words.column)

		if (reason !== undefined) lines.push(cited(issue, ` — ${reason}`))
	}

	return lines
}

function section(heading: string, lines: ReadonlyArray<string>): Array<string> {
	return lines.length === 0 ? [] : [heading, ...lines]
}

function waiting_lines(issues: ReadonlyArray<OpenIssueData>, stop: HumanStop): Array<string> {
	if (stop.label !== undefined) return labelled_lines(issues, stop.label)

	return stop.key === issue_human_stops.UNTRUSTED_AUTHOR_KEY ? untrusted_lines(issues) : []
}

// The person's stops come from their single list (`issue-human-stops.ts`), so a new one is listed here too.
function person_lines(issues: ReadonlyArray<OpenIssueData>, words: IdleWords): Array<string> {
	return issue_human_stops
		.idle_stops()
		.flatMap((stop) =>
			section(stop.idle_heading?.[words.column] ?? stop.key, waiting_lines(issues, stop)),
		)
}

function remaining_lines(reading: IdleReading, words: IdleWords): Array<string> {
	if (reading.issues === undefined) return [words.unreadable]

	const lines = [
		...person_lines(reading.issues, words),
		...section(words.stalled_heading, labelled_lines(reading.issues, RUN_STALLED_LABEL)),
		...section(words.dated_heading, dated_lines(reading.issues, reading.now_ms, words)),
	]

	return lines.length === 0 ? [words.nothing_left] : lines
}

function release_lines(age_ms: number | undefined, words: IdleWords): Array<string> {
	if (age_ms === undefined || age_ms <= RELEASE_AGE_LIMIT_MS) return []

	return [words.release_owed(release_plan.format_age(age_ms))]
}

function describe(
	reading: IdleReading,
	words = backlog_drive_idle_words.ENGLISH_IDLE_WORDS,
): string {
	return [
		words.idle_head,
		words.merged(reading.merged),
		...release_lines(reading.release_age_ms, words),
		...remaining_lines(reading, words),
	].join('\n')
}

async function read_pool(): Promise<ReadonlyArray<OpenIssueData> | undefined> {
	const read = await auto_ok_cli.fetch_opted_in()

	return read.kind === 'read' ? read.issues : undefined
}

async function read_release_age(): Promise<number | undefined> {
	const plan = await git_followup_pending.read_plan({})

	return release_plan.oldest_age_ms(plan, Date.now())
}

// A failed read only drops the line: the notice never waits on the release history.
async function release_age_or_none(ports: IdlePorts): Promise<number | undefined> {
	try {
		return await ports.read_release_age()
	} catch {
		return undefined
	}
}

// The pool is read only inside the marker's compose, so a repeat never reads it; the reading is kept
// for the localized body the caller sends.
async function emit_idle(read: () => Promise<IdleReading>): Promise<IdleReading | undefined> {
	const { IDLE_NOTICE, CHILD_LAUNCH } = run_event_stream.EVENT_KIND
	const readings: Array<IdleReading> = []
	const appended = await run_event_stream_emit.emit_once_since_with(
		IDLE_NOTICE,
		CHILD_LAUNCH,
		async () => {
			const reading = await read()

			readings.push(reading)

			return describe(reading)
		},
	)

	return appended === undefined ? undefined : readings[0]
}

async function send_idle(body: string): Promise<boolean> {
	return await telegram_notify.idle({ body, recovery: IDLE_RECOVERY })
}

const DEFAULT_PORTS: IdlePorts = {
	read_issues: read_pool,
	read_release_age,
	emit: emit_idle,
	send: send_idle,
	now_ms: () => Date.now(),
}

// The production `idle` port. Best-effort: the loop is only reporting, so a failed read or send is
// dropped rather than raised into the watch.
async function notify(state: DriveState, ports: IdlePorts = DEFAULT_PORTS): Promise<void> {
	try {
		const reading = await ports.emit(async () => ({
			merged: state.exclude.length,
			issues: await ports.read_issues(),
			now_ms: ports.now_ms(),
			release_age_ms: await release_age_or_none(ports),
		}))

		if (reading !== undefined) {
			await ports.send(describe(reading, backlog_drive_idle_words.session_words()))
		}
	} catch {
		// Reporting is best-effort: an idle notice we could not read or send is dropped.
	}
}

interface ShortfallPorts {
	free_lanes: () => Promise<number>
	emit: (compose: () => Promise<string>) => Promise<string | undefined>
	send: (body: string) => Promise<boolean>
}

function describe_shortfall(
	running: number,
	free: number,
	words = backlog_drive_idle_words.ENGLISH_IDLE_WORDS,
): string {
	return `${words.no_candidate}: ${words.shortfall(free, running)}`
}

async function emit_shortfall(compose: () => Promise<string>): Promise<string | undefined> {
	const { SHORTFALL_NOTICE, CHILD_LAUNCH } = run_event_stream.EVENT_KIND

	return await run_event_stream_emit.emit_once_since_with(SHORTFALL_NOTICE, CHILD_LAUNCH, compose)
}

async function send_shortfall(body: string): Promise<boolean> {
	return await telegram_notify.shortfall({ body, recovery: SHORTFALL_RECOVERY })
}

const SHORTFALL_PORTS: ShortfallPorts = {
	free_lanes: backlog_ready.drive_free_lane_count,
	emit: emit_shortfall,
	send: send_shortfall,
}

// An unreadable lane count reads as none free: no notice rather than a guess.
async function read_free(ports: ShortfallPorts): Promise<number> {
	try {
		return await ports.free_lanes()
	} catch {
		return 0
	}
}

// The production `shortfall` port, best-effort as `notify` is. Lanes all taken is no shortfall, so the
// marker is left unwritten and the episode stays open until a lane frees.
async function shortfall(
	state: DriveState,
	ports: ShortfallPorts = SHORTFALL_PORTS,
): Promise<void> {
	const free = await read_free(ports)

	if (free === 0) return

	try {
		const running = state.in_flight.length
		const appended = await ports.emit(async () => describe_shortfall(running, free))
		const words = backlog_drive_idle_words.session_words()

		if (appended !== undefined) await ports.send(describe_shortfall(running, free, words))
	} catch {
		// Reporting is best-effort: a shortfall notice we could not read or send is dropped.
	}
}

const backlog_drive_idle = {
	describe,
	describe_shortfall,
	emit_idle,
	noticed,
	notify,
	read_pool,
	shortfall,
}

export { backlog_drive_idle }
export type { IdlePorts, ShortfallPorts }
