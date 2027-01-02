import type { BoardDisplay, DisplayHeader } from '#scripts/run/board/run-board-display'
import type { BoardGather, DataPost } from '#scripts/run/board/run-board-state'

// joshuafolkken/kit#9182: what of a round may cross the wire (`run-board-wire.ts`) — the allow-list,
// every field of the round, of its posted data, of its frame and of the frame's header decided here by
// name. A field added to any of them without a decision fails the type check (`satisfies Record`), so
// nothing reaches a browser, or the terminal's own draw, unless it was named `SENT` here.
//
// Why a field stays behind:
// - `CLOCK`: it moves with the clock alone; every drawer stamps its own moment.
// - `FAST`: it crosses in the round's fast part (`WireFast`), so the header does not carry it twice.
// - `TOP`: it crosses once at the round's top (`WireSlow`), where the draw reads it.
// - `READ`: a read the board's own side never draws — the run's raw read, the plan itself, the GitHub
//   answers and when each was asked; the frame assembled from them is what crosses.
// - `SOUND`: the worker's own sound bookkeeping, which it alone decides the next cue by.

const SENT = 'sent'
const CLOCK = 'clock'
const FAST = 'fast'
const TOP = 'top'
const READ = 'read'
const SOUND = 'sound'

type Decision = typeof SENT | typeof CLOCK | typeof FAST | typeof TOP | typeof READ | typeof SOUND

// The round: the reads off the machine beside the worker's data and frame.
const ROUND = {
	local: READ,
	read_ms: READ,
	idle_since: READ,
	gauges: FAST,
	usages: FAST,
	budget_waits: FAST,
	quotas: FAST,
	sessions: FAST,
	read_failed_ms: TOP,
	read_error: TOP,
	data: TOP,
	display: SENT,
} as const satisfies Record<keyof BoardGather, Decision>

// The worker's data: the draw keeps only which run it is for.
const POSTED = {
	run_started_ms: TOP,
	starting_ms: TOP,
	plan: READ,
	known: READ,
	attempted_ms: READ,
	fetched_ms: READ,
	failed_ms: READ,
	plan_error: READ,
	closed: READ,
	closed_attempted_ms: READ,
	closed_asked: READ,
	closed_answered_ms: READ,
	thanks: READ,
	thanks_attempted_ms: READ,
	rate_limit: READ,
	rate_limit_attempted_ms: READ,
	issue_count: READ,
	issue_count_attempted_ms: READ,
	pinned: READ,
	pinned_attempted_ms: READ,
	in_flight: READ,
} as const satisfies Record<keyof DataPost, Decision>

// The frame: everything it draws, but the cue — which crosses with its round's count — and the sound
// it leaves the worker.
const DISPLAY = {
	header: SENT,
	notes: SENT,
	resume: SENT,
	throughput: SENT,
	thanks: SENT,
	pinned: SENT,
	is_planned: SENT,
	cue: TOP,
	carried: SOUND,
} as const satisfies Record<keyof BoardDisplay, Decision>

const HEADER = {
	now_ms: CLOCK,
	run_name: SENT,
	kit_version: SENT,
	notice: SENT,
	started_ms: SENT,
	ended_ms: SENT,
	activity: SENT,
	operations: SENT,
	layout: SENT,
	plan_fetched_ms: SENT,
	plan_saved_ms: SENT,
	plan_failed_ms: SENT,
	plan_error: SENT,
	read_failed_ms: TOP,
	read_error: TOP,
	progress_interval_ms: SENT,
	is_plan_loading: SENT,
	machine: FAST,
	usages: FAST,
	budget_waits: FAST,
	quotas: FAST,
	sessions: FAST,
	quota_hold: SENT,
	usual: SENT,
	lane_totals: SENT,
	lane_bands: SENT,
	lane_limit: SENT,
	occupied_count: SENT,
	lane_capacity: SENT,
	seats: SENT,
	found: SENT,
	is_investigation_on: SENT,
	repo: SENT,
	issue_count: SENT,
	rate_limit: SENT,
	scheduler_provider: SENT,
} as const satisfies Record<keyof DisplayHeader, Decision>

type Fields = Readonly<Record<string, Decision>>
type SentOf<F extends Fields> = { [K in keyof F]: F[K] extends typeof SENT ? K : never }[keyof F]

// The names `fields` sends.
function sent_of<F extends Fields>(fields: F): ReadonlyArray<SentOf<F> & string> {
	return Object.keys(fields).filter((key) => fields[key] === SENT) as Array<SentOf<F> & string>
}

// `value` with the fields `keys` names alone.
function picked<T extends object, K extends keyof T & string>(
	value: T,
	keys: ReadonlyArray<K>,
): Pick<T, K> {
	return Object.fromEntries(keys.map((key) => [key, value[key]])) as Pick<T, K>
}

const HEADER_SENT = sent_of(HEADER)
const DISPLAY_SENT = sent_of(DISPLAY)

type SentHeader = Pick<DisplayHeader, SentOf<typeof HEADER>>
type SentDisplay = Pick<BoardDisplay, SentOf<typeof DISPLAY>>

const run_board_wire_fields = { DISPLAY, DISPLAY_SENT, HEADER, HEADER_SENT, POSTED, ROUND, picked }

export { run_board_wire_fields }
export type { Decision, SentDisplay, SentHeader }
