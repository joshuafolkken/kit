import type { RunActivity } from './run-board-activity'
import type { Notice } from './run-board-header-notice'
import type { BoardLayout, BoardRow, QueuedEntry } from './run-board-layout-types'
import type { MachineGauges } from './run-board-machine-line'
import type { ItemStatus } from './run-board-status'
import type { WireCue, WireFast, WireSlow } from './run-board-wire'

// joshuafolkken/kit#9182: the field names of the values inside a projected round
// (`run-board-wire.ts`) that a change addresses most — the round's two parts, the machine's gauges,
// the run's activity and notice, the layout's lists, a row, its status, the cue. Each list is checked
// against its type (`satisfies Record`), so a field added to one fails the type check until it is
// named here; the wire's address table (`run-board-wire-ids.ts`) is built from these and from the
// allow-list (`run-board-wire-fields.ts`). A field named nowhere still crosses, by its name.

type Names<T> = Readonly<Record<keyof T, true>>

function names_of<T>(names: Names<T>): ReadonlyArray<string> {
	return Object.keys(names)
}

const FAST = names_of<WireFast>({ gauges: true, usages: true, budget_waits: true, quotas: true })
const SLOW = names_of<WireSlow>({
	is_posted: true,
	run_started_ms: true,
	display: true,
	cue: true,
	read_failed_ms: true,
	read_error: true,
})
const GAUGES = names_of<MachineGauges>({
	cpu_percent: true,
	memory_percent: true,
	swap_mb_per_s: true,
	memory_pressure: true,
})
const ACTIVITY = names_of<RunActivity>({
	setup: true,
	setup_ms: true,
	is_setup_working: true,
	last_event_ms: true,
	outage: true,
	latest: true,
	idle_ms: true,
	lane_events: true,
	pr_checks: true,
	first_lane_ms: true,
	is_stopped: true,
})
const NOTICE = names_of<Notice>({ cause: true, is_repeat: true, at_ms: true, is_settled: true })
const CAUSE = names_of<Notice['cause']>({ cue: true, word: true, issue: true })
const LAYOUT = names_of<BoardLayout>({
	active: true,
	queued: true,
	people: true,
	unreached: true,
	blockers: true,
	earlier: true,
	singles: true,
})
const ROW = names_of<BoardRow>({
	number: true,
	title: true,
	kind: true,
	priority: true,
	area: true,
	state: true,
	status: true,
	waits: true,
	reason: true,
	is_earlier: true,
	is_solo: true,
})
const QUEUED = names_of<Extract<QueuedEntry, { kind: 'epic' }>>({
	kind: true,
	epic: true,
	title: true,
	rows: true,
})
const STATUS = names_of<ItemStatus>({
	outcome: true,
	state: true,
	started_ms: true,
	spans: true,
	launched_ms: true,
	ended_ms: true,
	elapsed_ms: true,
	excluded_ms: true,
	gaps: true,
	lane: true,
	track: true,
	phase_ms: true,
	reason: true,
	paused_by: true,
	stop_reason: true,
	resume_wait: true,
	result: true,
	written_ms: true,
	is_live: true,
	is_adopted: true,
})
const CUE = names_of<WireCue>({ name: true, round: true })

const run_board_wire_names = {
	ACTIVITY,
	CAUSE,
	CUE,
	FAST,
	GAUGES,
	LAYOUT,
	NOTICE,
	QUEUED,
	ROW,
	SLOW,
	STATUS,
}

export { run_board_wire_names }
