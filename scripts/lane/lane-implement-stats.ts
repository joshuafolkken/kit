import { lane_implement_subagents, type ImplementLane } from './lane-implement-subagents'
import { lane_paused_spans, type PausedSpan, type PausedSpans } from './lane-paused-spans'
import { lane_stage_stats } from './lane-stage-stats'
import { lane_stats, type StatsWindow } from './lane-stats'
import type { ToolCall } from './lane-transcript-calls'
import { lane_transcript_stats } from './lane-transcript-stats'

// The implement stage broken down by what its time went on (joshuafolkken/kit#4887). The ledger's
// implement is one span per lane, dispatch to the ship's first stage (`lane-stage-stats.ts`); the lane's
// transcript holds every tool call inside it, so each call's span — from the latest end of the session's
// earlier calls to its own, the model's turn before it included — is put to one sub-stage, and `lane:stats` prints each one's
// median over the period's lanes.
//
// **A lane's implement ends at its first `ship` or `run:chain --join --ship` call**, so a lane that never shipped in the period
// has no implement here. **`review-fix` runs from `run:review` on, or from the call after an open
// `run:chain`** (no `--join`) whose output shows it ran `run:review` (joshuafolkken/kit#7566) — the round's
// reviewer, fixes and their scoped checks; before it, an edit is `edit`, a scoped check, gate or open
// `run:chain` is `check`, and any other call is `plan`
// before the first edit, `read` after it. **A session's first call spans its own duration**, so the gap
// between two sessions of one lane is nobody's. **Nor is the time the lane stood paused**: a
// `lane:pause` leaves the call in flight on the clock, so its overlap with the lane's paused spans is
// taken out (joshuafolkken/kit#5168).

const SUB_STAGES = ['plan', 'read', 'edit', 'check', 'review-fix'] as const
type SubStage = (typeof SUB_STAGES)[number]
const [PLAN, READ, EDIT, CHECK, REVIEW_FIX] = SUB_STAGES
type Totals = ReadonlyMap<SubStage, number>
const LINT_RELATED = 'lint:related'

const EDIT_TOOLS: ReadonlySet<string> = new Set(['Edit', 'MultiEdit', 'NotebookEdit', 'Write'])
const CHECK_COMMANDS: ReadonlySet<string> = new Set([
	'check:related',
	'cspell:dot',
	'gate',
	LINT_RELATED,
	'metrics',
	'test:pinned',
	'test:related',
])
const REVIEW_COMMANDS: ReadonlySet<string> = new Set(['review:brief', 'run:review'])
const SHIP_COMMANDS: ReadonlySet<string> = new Set(['ship'])
const JOIN_FLAG = /\s--join(?:\s|$)/u
const SHIP_FLAG = /\s--ship(?:\s|=|$)/u
const CHAIN_REACHED_SHIP = /^run:chain \d+ — (?:ran (?:[^\s]+ → )*ship$|stopped at ship \()/mu
const CHAIN_RAN_REVIEW = /^run:chain \d+ — ran (?:[^\s]+ → )*run:review$/mu
const FIRST_LINT_ROW = `lane first ${LINT_RELATED}`
// `backgrounded` counts a subagent row's untimed calls (`lane-implement-subagents.ts`); a sub-stage has none.
const COLUMNS = [
	'implement sub-stage',
	'lanes',
	'median (min)',
	'max (min)',
	'backgrounded',
] as const

interface Phase {
	edited: boolean
	reviewing: boolean
	chained: boolean
}

// The latest end of the calls seen so far in one session; calls run side by side overlap.
interface Reach {
	session_id: ToolCall['session_id'] | undefined
	end_ms: number
}

const NO_REACH: Reach = { session_id: undefined, end_ms: 0 }

function runs_any(call: ToolCall, names: ReadonlySet<string>): boolean {
	return lane_transcript_stats.josh_commands(call.command).some((name) => names.has(name))
}

function is_edit(call: ToolCall): boolean {
	return EDIT_TOOLS.has(call.tool ?? '')
}

function opens_chain(segment: string): boolean {
	return (
		lane_transcript_stats.josh_commands(segment).includes('run:chain') && !JOIN_FLAG.test(segment)
	)
}

function runs_open_chain(call: ToolCall): boolean {
	return lane_transcript_stats
		.command_segments(call.command)
		.some((segment) => opens_chain(segment))
}

function is_check(call: ToolCall): boolean {
	return runs_any(call, CHECK_COMMANDS) || runs_open_chain(call)
}

function chain_ran_review(call: ToolCall): boolean {
	return runs_open_chain(call) && CHAIN_RAN_REVIEW.test(call.output)
}

// The phase once `call` ran: an edit, or a review started, holds for the rest of the lane; an open
// `run:chain` is its own `check` and, once it ran `run:review`, starts the review from the next call —
// one that stopped before it leaves the fix and re-run that follow in `edit` and `check`.
function next_phase(call: ToolCall, phase: Phase): Phase {
	return {
		edited: phase.edited || is_edit(call),
		reviewing: phase.reviewing || phase.chained || runs_any(call, REVIEW_COMMANDS),
		chained: phase.chained || chain_ran_review(call),
	}
}

function sub_stage_of(call: ToolCall, phase: Phase): SubStage {
	if (phase.reviewing) return REVIEW_FIX
	if (is_edit(call)) return EDIT
	if (is_check(call)) return CHECK

	return phase.edited ? READ : PLAN
}

function end_ms(call: ToolCall): number {
	return call.started_ms + (call.duration_ms ?? 0)
}

function span_ms(call: ToolCall, reach: Reach): number {
	if (reach.session_id !== call.session_id) return call.duration_ms ?? 0

	return Math.max(0, end_ms(call) - reach.end_ms)
}

function next_reach(call: ToolCall, reach: Reach): Reach {
	const latest = reach.session_id === call.session_id ? reach.end_ms : 0

	return { session_id: call.session_id, end_ms: Math.max(latest, end_ms(call)) }
}

// The call's span less the time its lane stood paused inside it.
function active_ms(call: ToolCall, reach: Reach, paused: ReadonlyArray<PausedSpan>): number {
	const span = span_ms(call, reach)
	const end = end_ms(call)

	return span - lane_paused_spans.overlap_ms(paused, end - span, end)
}

// One implement call with the sub-stage its span went to, where that span starts and the span
// less its paused overlap.
interface StagedCall {
	call: ToolCall
	stage: SubStage
	from_ms: number
	active_ms: number
}

// One lane's implement calls, oldest first, each put to its sub-stage.
function staged(
	calls: ReadonlyArray<ToolCall>,
	paused: ReadonlyArray<PausedSpan>,
): Array<StagedCall> {
	const result: Array<StagedCall> = []
	let phase: Phase = { edited: false, reviewing: false, chained: false }
	let reach = NO_REACH

	for (const call of calls) {
		phase = next_phase(call, phase)
		result.push({
			call,
			stage: sub_stage_of(call, phase),
			from_ms: end_ms(call) - span_ms(call, reach),
			active_ms: active_ms(call, reach, paused),
		})
		reach = next_reach(call, reach)
	}

	return result
}

// One lane's implement calls that went to `stage`, oldest first.
function stage_calls(lane: ImplementLane, stage: SubStage): Array<StagedCall> {
	return staged(lane.calls, lane.paused).filter((entry) => entry.stage === stage)
}

// Each sub-stage's summed span over one lane's implement calls, oldest first.
function lane_totals(calls: ReadonlyArray<ToolCall>, paused: ReadonlyArray<PausedSpan>): Totals {
	const totals = new Map<SubStage, number>(SUB_STAGES.map((stage) => [stage, 0]))

	for (const entry of staged(calls, paused)) {
		totals.set(entry.stage, (totals.get(entry.stage) ?? 0) + entry.active_ms)
	}

	return totals
}

function chain_ships(segment: string): boolean {
	return (
		lane_transcript_stats.josh_commands(segment).includes('run:chain') &&
		JOIN_FLAG.test(segment) &&
		SHIP_FLAG.test(segment)
	)
}

function starts_ship(call: ToolCall): boolean {
	return (
		runs_any(call, SHIP_COMMANDS) ||
		(CHAIN_REACHED_SHIP.test(call.output) &&
			lane_transcript_stats.command_segments(call.command).some((segment) => chain_ships(segment)))
	)
}

// One lane's calls before its first ship, including the clean join's ship option.
function implement_calls(calls: ReadonlyArray<ToolCall>): ReadonlyArray<ToolCall> | undefined {
	const ship = calls.findIndex((call) => starts_ship(call))

	return ship === -1 ? undefined : calls.slice(0, ship)
}

function lanes_of(calls: ReadonlyArray<ToolCall>): Array<ReadonlyArray<ToolCall>> {
	const lanes = [...new Set(calls.map((call) => call.lane))]

	return lanes.map((lane) =>
		calls
			.filter((call) => call.lane === lane)
			.toSorted((left, right) => left.started_ms - right.started_ms),
	)
}

// One lane's implement calls and paused spans, or `undefined` when it never shipped.
function implement_lane(
	lane: ReadonlyArray<ToolCall>,
	paused: PausedSpans,
): ImplementLane | undefined {
	const implement = implement_calls(lane)
	const spans = lane_paused_spans.of_lane(paused, lane[0]?.lane ?? '')

	return implement === undefined ? undefined : { calls: implement, paused: spans }
}

// The implement calls and paused spans of each lane that shipped in `window`.
function implement_lanes(
	calls: ReadonlyArray<ToolCall>,
	window: StatsWindow,
	paused: PausedSpans,
): Array<ImplementLane> {
	const lanes = lanes_of(lane_transcript_stats.in_period(calls, window))

	return lanes.flatMap((lane) => implement_lane(lane, paused) ?? [])
}

// The sub-stage totals of each lane that shipped in `window`.
function lane_totals_in(
	calls: ReadonlyArray<ToolCall>,
	window: StatsWindow,
	paused: PausedSpans,
): Array<Totals> {
	return implement_lanes(calls, window, paused).map((lane) => lane_totals(lane.calls, lane.paused))
}

function minutes_row(label: string, values: ReadonlyArray<number>): Array<string> {
	return [
		label,
		String(values.length),
		lane_stage_stats.cell(lane_stats.median(values)),
		lane_stage_stats.cell(lane_stats.peak(values)),
		'',
	]
}

function stage_row(stage: SubStage, totals: ReadonlyArray<Totals>): Array<string> {
	return minutes_row(
		stage,
		totals.map((lane) => lane.get(stage) ?? 0),
	)
}

// One lane's first timed solo `lint:related` less its paused overlap, or `undefined` when it ran none; a
// backgrounded call, or one whose session ended before its result, has no duration to count, and a
// chained call's duration holds its other commands too (joshuafolkken/kit#5785).
function first_lint_ms(lane: ImplementLane): number | undefined {
	const first = lane_transcript_stats
		.solo_calls(lane.calls, LINT_RELATED)
		.find((call) => call.duration_ms !== undefined)

	return first === undefined ? undefined : active_ms(first, NO_REACH, lane.paused)
}

// How many lanes a cold first `lint:related` held up (joshuafolkken/kit#5714); no row when none ran one.
function first_lint_rows(lanes: ReadonlyArray<ImplementLane>): Array<Array<string>> {
	const values = lanes.flatMap((lane) => first_lint_ms(lane) ?? [])

	return values.length === 0 ? [] : [minutes_row(FIRST_LINT_ROW, values)]
}

// The period's table: `calls` is every lane session's calls, filtered here to `window`; `paused` is
// each lane's paused spans (`lane-paused-spans.ts`). The sub-stages, the lane first `lint:related` row,
// then the subagents by agent type (`lane-implement-subagents.ts`).
function table(calls: ReadonlyArray<ToolCall>, window: StatsWindow, paused: PausedSpans): string {
	const lanes = implement_lanes(calls, window, paused)
	const totals = lanes.map((lane) => lane_totals(lane.calls, lane.paused))
	const rows = [
		...SUB_STAGES.map((stage) => stage_row(stage, totals)),
		...first_lint_rows(lanes),
		...lane_implement_subagents.rows(lanes),
	]

	return [
		lane_stats.to_row(COLUMNS),
		lane_stats.to_row(COLUMNS.map(() => '---')),
		...rows.map((row) => lane_stats.to_row(row)),
	].join('\n')
}

const lane_implement_stats = {
	EDIT_TOOLS,
	SUB_STAGES,
	implement_lanes,
	lane_totals_in,
	stage_calls,
	staged,
	table,
}

export type { StagedCall, SubStage }
export { lane_implement_stats }
