import type { RunEvent } from '#scripts/run/event/run-event-stream'
import { lane_active_lanes_stats } from './lane-active-lanes-stats'
import { lane_catch_rate_stats } from './lane-catch-rate-stats'
import { lane_chain_stop_stats } from './lane-chain-stop-stats'
import { lane_check_stats } from './lane-check-stats'
import { lane_ci_path_stats } from './lane-ci-path-stats'
import { lane_claim_stats } from './lane-claim-stats'
import { lane_concurrency_stats } from './lane-concurrency-stats'
import { lane_core_wait_stats } from './lane-core-wait-stats'
import { lane_cut_stats } from './lane-cut-stats'
import { lane_dispatch_wait_stats } from './lane-dispatch-wait-stats'
import { lane_early_push_stats } from './lane-early-push-stats'
import { lane_gap_stats } from './lane-gap-stats'
import { lane_held_stats } from './lane-held-stats'
import { lane_human_wait_stats, type HumanWait } from './lane-human-wait-stats'
import { lane_implement_rate } from './lane-implement-rate'
import { lane_implement_read } from './lane-implement-read'
import { lane_implement_read_calls } from './lane-implement-read-calls'
import { lane_implement_stats } from './lane-implement-stats'
import { lane_implement_tool_split } from './lane-implement-tool-split'
import type { lane_ledger } from './lane-ledger'
import { lane_lint_related_stats } from './lane-lint-related-stats'
import { lane_model_stats } from './lane-model-stats'
import { lane_park_wait_stats } from './lane-park-wait-stats'
import { lane_paused_spans } from './lane-paused-spans'
import { lane_prefix_stats, type SessionPrefix } from './lane-prefix-stats'
import { lane_process_stats } from './lane-process-stats'
import { lane_record_command_stats } from './lane-record-command-stats'
import { lane_round_one_stats } from './lane-round-one-stats'
import { lane_round_two_stats } from './lane-round-two-stats'
import { lane_ship_lap_stats } from './lane-ship-lap-stats'
import { lane_size_stats } from './lane-size-stats'
import { lane_split_stats } from './lane-split-stats'
import { lane_stage_stats } from './lane-stage-stats'
import type { StatsWindow } from './lane-stats'
import { lane_stop_check_stats } from './lane-stop-check-stats'
import { lane_stop_stats } from './lane-stop-stats'
import type { TableOptions } from './lane-table-rows'
import { lane_test_related_stats } from './lane-test-related-stats'
import type { ToolCall } from './lane-transcript-calls'
import { lane_transcript_stats } from './lane-transcript-stats'
import { lane_turn_stats } from './lane-turn-stats'

// The tables `josh lane:stats` prints under the period's row — the single source `josh lane:value
// cell` reads one cell of (joshuafolkken/kit#5144), so a measurement never copies an aggregation.

interface PeriodRecords {
	entries: ReturnType<typeof lane_ledger.read_entries>
	events: ReadonlyArray<RunEvent>
	calls: ReadonlyArray<ToolCall>
	// The waits on a person (`lane-human-wait-read.ts`); absent, none were read.
	human_waits?: ReadonlyArray<HumanWait>
	// Each lane session's first request (`lane-prefix-stats.ts`); absent, none were read.
	prefixes?: ReadonlyArray<SessionPrefix>
}

// The tables read from the lane transcripts, under the followup critical path table.
function call_tables(
	entries: PeriodRecords['entries'],
	calls: ReadonlyArray<ToolCall>,
	window: StatsWindow,
): Array<string> {
	const paused = lane_paused_spans.by_lane(entries)

	return [
		lane_implement_stats.table(calls, window, paused),
		lane_implement_tool_split.table(calls, window, paused),
		lane_implement_read.table(calls, window, paused),
		lane_implement_read_calls.table(calls, window, paused),
		lane_implement_read_calls.check_table(calls, window, paused),
		lane_turn_stats.table(entries, calls, window),
	]
}

// The tables of where a lane stopped and waited — `josh ship`'s stops, the waits on a person,
// `run:chain`'s stops, and the gaps and cuts between a lane's runs.
function stop_tables(
	entries: PeriodRecords['entries'],
	events: ReadonlyArray<RunEvent>,
	window: StatsWindow,
	human_waits: ReadonlyArray<HumanWait>,
): Array<string> {
	return [
		lane_stop_stats.table(entries, window, events),
		lane_human_wait_stats.table(human_waits, window),
		lane_park_wait_stats.table(human_waits, window),
		lane_stop_check_stats.check_table(entries, window, events),
		lane_stop_check_stats.longest_table(entries, window, events),
		lane_chain_stop_stats.table(entries, window),
		lane_gap_stats.table(entries, window, events),
		lane_cut_stats.table(entries, window, events),
	]
}

// The tables of a lane's review rounds, its size against the plan and what it waited on before work.
function plan_tables(
	{ entries, events }: PeriodRecords,
	window: StatsWindow,
	options: TableOptions,
): Array<string> {
	return [
		lane_round_one_stats.table(entries, window),
		lane_round_two_stats.table(entries, window),
		lane_early_push_stats.table(entries, window),
		lane_split_stats.table(entries, window),
		lane_size_stats.table(entries, window, options),
		lane_implement_rate.table(entries, window),
		lane_held_stats.table(entries, window),
		lane_held_stats.cause_table(entries, window),
		lane_held_stats.blocker_table(entries, window),
		lane_dispatch_wait_stats.table(entries, window, events),
		lane_model_stats.table(entries, window),
		lane_core_wait_stats.table(entries, window, options),
	]
}

// The tables read from the lane sessions as a whole — their verification calls, first requests,
// recording commands and overlap — closing the period's tables.
function session_tables(
	{ entries, calls, prefixes = [] }: PeriodRecords,
	window: StatsWindow,
): Array<string> {
	return [
		lane_transcript_stats.table(calls, window),
		lane_prefix_stats.table(prefixes, calls, window),
		lane_record_command_stats.table(entries, calls, window),
		lane_concurrency_stats.table(entries, calls, window),
	]
}

// The tables under the period's row, in the order `lane:stats` prints them; `options` caps the
// per-lane tables (`lane-table-rows.ts`).
function tables_of(
	records: PeriodRecords,
	window: StatsWindow,
	options: TableOptions,
): Array<string> {
	const { entries, events, calls, human_waits = [] } = records

	return [
		lane_active_lanes_stats.table(entries, window),
		lane_active_lanes_stats.filled_table(entries, window),
		lane_stage_stats.table(entries, window),
		lane_ship_lap_stats.table(entries, window),
		lane_ci_path_stats.table(entries, window),
		...call_tables(entries, calls, window),
		...stop_tables(entries, events, window, human_waits),
		...plan_tables(records, window, options),
		lane_process_stats.table(entries, window),
		lane_check_stats.table(entries, window),
		lane_catch_rate_stats.table(entries, window),
		lane_claim_stats.table(entries, window),
		lane_test_related_stats.table(entries, window),
		lane_test_related_stats.trigger_table(entries, window),
		lane_lint_related_stats.table(entries, window),
		...session_tables(records, window),
	]
}

const lane_stats_tables = { tables_of }

export type { PeriodRecords }
export { lane_stats_tables }
