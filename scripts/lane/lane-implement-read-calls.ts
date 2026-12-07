import { time_shell } from '#scripts/time-runtime/time-shell'
import { lane_implement_read } from './lane-implement-read'
import { lane_implement_stats, type StagedCall, type SubStage } from './lane-implement-stats'
import type { ImplementLane } from './lane-implement-subagents'
import type { PausedSpans } from './lane-paused-spans'
import { lane_stage_stats } from './lane-stage-stats'
import { lane_stats, type StatsWindow } from './lane-stats'
import type { ToolCall } from './lane-transcript-calls'
import { lane_transcript_stats } from './lane-transcript-stats'

// An implement sub-stage's tool time broken down by call kind, so a shortening Issue can pick its
// target: `read` (joshuafolkken/kit#7548) and `check` (joshuafolkken/kit#9484, which scoped check ran
// how often). A josh run is `josh <subcommand>`, another Bash command its leading word past a `cd`, a
// subagent `Agent:<type>`, any other call its tool name.

const BASH_TOOL = 'Bash'
const AGENT_TOOL = 'Agent'
const UNKNOWN = 'unknown'
const TOP_KINDS = 10
const READ_STAGE: SubStage = 'read'
const CHECK_STAGE: SubStage = 'check'
const VALUE_COLUMNS = ['calls', 'lanes', 'median per lane (min)', 'total (min)'] as const

interface CallTotal {
	calls: number
	ms: number
}

interface KindRow {
	kind: string
	lanes: ReadonlyArray<CallTotal>
	total_ms: number
}

// The command `time_shell` reads at the command position — past assignments, wrappers and navigation
// builtins such as `cd` — so the kinds match the per-command tables.
function leading_word(command: string): string {
	const word = time_shell.leading_word(time_shell.unquoted(command))

	return word === '' ? UNKNOWN : word
}

function bash_kind(command = ''): string {
	const josh = lane_transcript_stats.josh_commands(command)

	return josh.length > 0 ? `josh ${josh.join('+')}` : leading_word(command)
}

function agent_kind(call: ToolCall): string {
	return `${AGENT_TOOL}:${call.subagent?.type ?? UNKNOWN}`
}

function kind_of(call: ToolCall): string {
	if (call.tool === BASH_TOOL) return bash_kind(call.command)
	if (call.tool === AGENT_TOOL) return agent_kind(call)

	return call.tool ?? UNKNOWN
}

function stage_calls(lane: ImplementLane, stage: SubStage): Array<StagedCall> {
	return lane_implement_stats
		.staged(lane.calls, lane.paused)
		.filter((entry) => entry.stage === stage)
}

// One lane's `stage` calls and their tool time, by kind.
function lane_kinds(lane: ImplementLane, stage: SubStage): Map<string, CallTotal> {
	const totals = new Map<string, CallTotal>()

	for (const entry of stage_calls(lane, stage)) {
		const kind = kind_of(entry.call)
		const total = totals.get(kind) ?? { calls: 0, ms: 0 }

		totals.set(kind, { calls: total.calls + 1, ms: total.ms + lane_implement_read.tool_ms(entry) })
	}

	return totals
}

// Each kind's per-lane totals, over the lanes that made such a call.
function by_kind(lanes: ReadonlyArray<Map<string, CallTotal>>): Array<KindRow> {
	const kinds = new Map<string, Array<CallTotal>>()
	const entries = lanes.flatMap((totals) => [...totals])

	for (const [kind, total] of entries) {
		kinds.set(kind, [...(kinds.get(kind) ?? []), total])
	}

	return [...kinds].map(([kind, totals]) => ({
		kind,
		lanes: totals,
		total_ms: lane_implement_read.sum(totals.map((total) => total.ms)),
	}))
}

function by_total(left: KindRow, right: KindRow): number {
	return right.total_ms - left.total_ms || left.kind.localeCompare(right.kind)
}

function kind_row({ kind, lanes, total_ms }: KindRow): Array<string> {
	return [
		kind,
		String(lane_implement_read.sum(lanes.map((total) => total.calls))),
		String(lanes.length),
		lane_stage_stats.cell(lane_stats.median(lanes.map((total) => total.ms))),
		lane_stage_stats.cell(total_ms),
	]
}

// The period's table: the kinds that took the most `stage` tool time over the lanes that shipped in `window`.
function stage_table(
	stage: SubStage,
	calls: ReadonlyArray<ToolCall>,
	window: StatsWindow,
	paused: PausedSpans,
): string {
	const lanes = lane_implement_stats
		.implement_lanes(calls, window, paused)
		.map((lane) => lane_kinds(lane, stage))
	const rows = by_kind(lanes).toSorted(by_total).slice(0, TOP_KINDS)
	const columns = [`implement ${stage} by call`, ...VALUE_COLUMNS]

	return [
		lane_stats.to_row(columns),
		lane_stats.to_row(columns.map(() => '---')),
		...rows.map((row) => lane_stats.to_row(kind_row(row))),
	].join('\n')
}

function table(calls: ReadonlyArray<ToolCall>, window: StatsWindow, paused: PausedSpans): string {
	return stage_table(READ_STAGE, calls, window, paused)
}

function check_table(
	calls: ReadonlyArray<ToolCall>,
	window: StatsWindow,
	paused: PausedSpans,
): string {
	return stage_table(CHECK_STAGE, calls, window, paused)
}

const lane_implement_read_calls = { check_table, kind_of, table }

export { lane_implement_read_calls }
