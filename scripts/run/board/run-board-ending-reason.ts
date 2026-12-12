import { has_label_name, RUN_STALLED_LABEL } from '#scripts/issue/issue-labels'
import { lane_withdrawer_text } from '#scripts/lane/lane-withdrawer-text'
import { run_event_kind } from '#scripts/run/event/run-event-kind'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { run_stalled } from '#scripts/run/park/run-stalled'
import { run_board_render_title } from './render/run-board-render-title'
import { run_board_lane_stop } from './run-board-lane-stop'
import type { BoardRow, RowRead, RowReason } from './run-board-layout'
import { run_board_pause } from './run-board-pause'
import type { ItemState, ItemStatus } from './run-board-status'

// Why a child's park or withdraw ended it, in the ending event's own words — the reason its board row
// draws and its park note carries.

const KIND = run_event_kind.EVENT_KIND
const CAUSE_LIMIT = 120
// `#<N> parked`, `#<N> parked (<reason>)` and `#<N> waiting on #<M>` lose their leading number, so a
// waiting park does not name its issue twice.
const PARK_PREFIX = /^#\d+ (?:parked\s*)?/u
const PARENTHESES = /^\((?<inner>.*)\)$/u
// `#<N> withdrawn by <who>: <reason>` — every withdrawer `lane-withdraw.ts` names.
const WITHDRAW_PREFIX = new RegExp(
	String.raw`^#\d+ withdrawn by (?:${lane_withdrawer_text.NAMES.join('|')}):\s*`,
	'u',
)

// `#<N> parked (needs-decision)` reads as the reason `needs-decision`; a bare park has none.
function park_reason(event: RunEvent): string {
	const rest = event.text.replace(PARK_PREFIX, '')

	return PARENTHESES.exec(rest)?.groups?.['inner'] ?? rest
}

// A withdraw's reason after its prefix; a text in any other shape carries none.
function withdraw_reason(event: RunEvent): string {
	const rest = event.text.replace(WITHDRAW_PREFIX, '')

	return rest === event.text ? '' : rest.trim()
}

// A `run:stalled` park reads as its cause and the action that resumes it (`run-stalled.ts`), or as
// the blockers that still hold it; any other park as its reason.
function park_row_reason(
	issue: number,
	reason: string,
	is_backlog_live: boolean,
	waits: ReadonlyArray<string> = [],
): string {
	const cause = run_stalled.cause_of(reason)

	if (cause === undefined) return reason

	if (waits.length > 0) return run_stalled.waiting_text(waits)

	return run_stalled.row_text(
		issue,
		run_board_render_title.title_of(cause, CAUSE_LIMIT),
		is_backlog_live,
	)
}

// The reason an ending event gives, `undefined` for an event that is neither a park nor a withdraw or
// that gives none.
function reason_of(event: RunEvent): string | undefined {
	if (event.kind === KIND.PARK) return park_reason(event) || undefined

	return event.kind === KIND.WITHDRAW ? withdraw_reason(event) || undefined : undefined
}

interface EndingRecord {
	reason?: string
	elapsed_ms?: number
	excluded_ms?: number
}

// What an ending event records for its row: the reason it gives and the lane time its writer recorded
// (joshuafolkken/kit#4481) with the host's stops it took out (joshuafolkken/kit#7866), each only where
// the event carries it.
function recorded_of(event: RunEvent): EndingRecord {
	const reason = reason_of(event)
	const { elapsed_ms, excluded_ms } = event

	return {
		...(reason !== undefined && { reason }),
		...(elapsed_ms !== undefined && { elapsed_ms }),
		...(excluded_ms !== undefined && { excluded_ms }),
	}
}

// Label-only stalls have no event cause; the current run still selects their resume action, unless a
// standing blocker holds the row, which then waits on it.
function stalled_reason(
	number: number,
	read: Pick<RowRead, 'is_backlog_live'>,
	waits: ReadonlyArray<string> = [],
): RowReason {
	if (waits.length > 0) return { tail: run_stalled.waiting_text(waits) }

	return { tail: run_stalled.row_text(number, '', read.is_backlog_live) }
}

const STALLED_STATES: ReadonlySet<string> = new Set(['stopped', 'parked'])

function is_stalled(status: ItemStatus, labels: ReadonlyArray<string> = []): boolean {
	return STALLED_STATES.has(status.state) && has_label_name(labels, RUN_STALLED_LABEL)
}

// Each finished state that did not merge: how its tail names it, and the reason it draws when none
// was recorded.
const FINISHED_ENDINGS: Partial<Record<ItemState, string>> = {
	done: 'Closed without a merged PR',
	withdrawn: 'Run withdrawn',
	already_done: 'Closed with verified evidence',
}

// Finished rows name why no action remains; merge rows keep their existing tail.
function tail_of(status: ItemStatus): string | undefined {
	const ending = FINISHED_ENDINGS[status.state]

	if (ending === undefined) return status.reason

	return status.outcome?.summary ?? ending
}

// joshuafolkken/kit#7750: a missing `in-progress` is named as the fact it is; a running row only notes it.
function unlabelled_tail(status: ItemStatus): string {
	const fact = run_board_lane_stop.UNLABELLED_REASON

	return status.state === 'running' ? fact : `stopped · ${fact}`
}

// joshuafolkken/kit#6577: what stopped a lane, or the ship of a child still working, by the command its
// record or labels name (`run-board-lane-stop.ts`).
// A stop no command named is drawn only where an outage wait still has to be said.
function unreasoned_tail(status: ItemStatus): string | undefined {
	return status.resume_wait === undefined ? undefined : 'stopped'
}

function stop_tail(status: ItemStatus): string | undefined {
	const reason = status.stop_reason
	if (reason === undefined) return unreasoned_tail(status)
	if (reason === run_board_lane_stop.UNLABELLED_REASON) return unlabelled_tail(status)

	const subject = status.state === 'running' ? 'ship stopped' : 'stopped'

	return `${subject} by ${reason}`
}

// joshuafolkken/kit#8855: a stopped child an outage left awaiting a restart names that wait last.
function stop_reason_of(status: ItemStatus): RowReason | undefined {
	const tail = stop_tail(status)
	if (tail === undefined) return undefined
	const wait = status.resume_wait

	return { tail: wait === undefined ? tail : `${tail} · ${wait}` }
}

function stop_row_reason(status: ItemStatus): Pick<BoardRow, 'reason'> {
	const reason = stop_reason_of(status)

	return reason === undefined ? {} : { reason }
}

// joshuafolkken/kit#7901: a ⏳ lane row no ending reason names says why it waits and what starts it.
// Its blockers follow its title (`🔗`), so the tail names only the move that clears them: an upstream
// Issue's close (`owner/repo#N`), a blocker's merge here, both where both hold it, else the next free
// lane a retry starts in.
const WAITING_TAILS = {
	free: 'retry · → next free lane',
	blocker: '→ starts on blocker merge',
	upstream: '→ starts on upstream close',
	both: '→ starts on merge + close',
}

function blocked_tail(waits: ReadonlyArray<string>): string {
	const upstream_count = waits.filter((wait) => wait.includes('#')).length

	if (upstream_count === 0) return WAITING_TAILS.blocker

	return upstream_count === waits.length ? WAITING_TAILS.upstream : WAITING_TAILS.both
}

// With no blocker, what the plan row would say holds it (a running lane's path, the solo gate, …)
// before the free lane a retry starts in (joshuafolkken/kit#8497).
function waiting_reason(
	number: number,
	read: RowRead,
	waits: ReadonlyArray<string> = [],
): RowReason {
	if (waits.length > 0) return { tail: blocked_tail(waits) }

	return read.held_of?.(number) ?? { tail: WAITING_TAILS.free }
}

// A row no reason was recorded for: a ⏳ wait's next move, a stall's resume, else what stopped it.
function unrecorded_reason(
	number: number,
	status: ItemStatus,
	read: RowRead,
	waits: ReadonlyArray<string> | undefined,
): Pick<BoardRow, 'reason'> {
	if (status.state === 'waiting') return { reason: waiting_reason(number, read, waits) }

	return is_stalled(status, read.labels.get(number))
		? { reason: stalled_reason(number, read, waits) }
		: stop_row_reason(status)
}

// Raw event reasons remain cacheable; only drawing selects an action from the current live state.
function ending_row_reason(
	number: number,
	status: ItemStatus,
	read: RowRead,
): Pick<BoardRow, 'reason'> {
	const reason = tail_of(status)
	const waits = read.waits?.get(number)

	if (reason === undefined) return unrecorded_reason(number, status, read, waits)

	const tail = park_row_reason(number, reason, read.is_backlog_live === true, waits)

	return {
		reason: { tail, ...(status.outcome !== undefined && { evidence_url: status.outcome.url }) },
	}
}

function row_reason(number: number, status: ItemStatus, read: RowRead): Pick<BoardRow, 'reason'> {
	const pause =
		status.state === 'parked' ? run_board_pause.reason_of(number, read, status) : undefined

	return pause === undefined ? ending_row_reason(number, status, read) : { reason: pause }
}

const run_board_ending_reason = {
	WAITING_TAILS,
	park_reason,
	park_row_reason,
	reason_of,
	recorded_of,
	row_reason,
	stalled_reason,
}

export { run_board_ending_reason }
