import { lane_chain_stop_cause } from './lane-chain-stop-cause'
import { lane_ledger, type LedgerEntry } from './lane-ledger'
import type { ChainEntry, ChainStopCause } from './lane-ledger-schema-ship'
import { lane_stage_stats } from './lane-stage-stats'
import { lane_stats, type StatsWindow } from './lane-stats'

// Why `josh run:chain` stopped and what each cause cost: the ledger's `chain` entries of one period
// reduced to one row per stage and reason, printed by `josh lane:stats` so the re-runs that dominate a
// lane's implement time are counted by cause (joshuafolkken/kit#7024).
//
// **A stop lasts until the run goes on for its issue** — the next `run:chain` or `josh ship` lap to
// start, its end less its length: a held review is settled and shipped, not re-chained
// (joshuafolkken/kit#7580). A stop nothing followed is counted under `not re-run`, kept out of the
// minutes.
//
// **Each row names the stop's cause** (`stage (reason: cause)`) and whether it is a hand-over by design
// — a stop the run passes on, not one worth removing (joshuafolkken/kit#9492).

const COLUMNS = [
	'stopped at',
	'stops',
	'to re-run (min)',
	'median (min)',
	'not re-run',
	'handover',
] as const
const JOIN_SUFFIX = ' --join'
const HOLD_EXIT_CODE = 0
const UNKNOWN_EXIT_CODE = -1
const { NOT_MEASURED, is_number } = lane_stage_stats
// A period with no stop: the table still prints, so a reader sees zero stops rather than no table.
const NONE_ROW = ['none', '0', NOT_MEASURED, NOT_MEASURED, '0', NOT_MEASURED]

type StopReason = NonNullable<ChainEntry['reason']>

interface ChainStop {
	cause: string
	is_handover: boolean
	wait_ms: number | undefined
}

// A ledger row that marks the run going on: a `run:chain` or a `josh ship` lap.
type Resume = Extract<
	LedgerEntry,
	{ kind: typeof lane_ledger.KIND.CHAIN | typeof lane_ledger.KIND.SHIP_LAP }
>

function is_chain(entry: LedgerEntry): entry is ChainEntry {
	return entry.kind === lane_ledger.KIND.CHAIN
}

function is_resume(entry: LedgerEntry): entry is Resume {
	return is_chain(entry) || entry.kind === lane_ledger.KIND.SHIP_LAP
}

function started_ms(run: Resume): number {
	return Date.parse(run.at) - run.elapsed_ms
}

function wait_ms(stop: ChainEntry, runs: ReadonlyArray<Resume>): number | undefined {
	const stopped_ms = Date.parse(stop.at)
	const starts = runs
		.filter((run) => run.issue === stop.issue)
		.map((run) => started_ms(run))
		.filter((at) => at >= stopped_ms)

	return starts.length === 0 ? undefined : Math.min(...starts) - stopped_ms
}

// The recorded cause, or on a line written before it was (joshuafolkken/kit#9492) the one its exit code
// and refusal name; a line with no exit code read as an exit outside the known codes.
function stop_cause_of(chain: ChainEntry, stage: string, reason: StopReason): ChainStopCause {
	if (chain.cause !== undefined) return chain.cause
	const exit_code = chain.exit_code ?? (reason === 'hold' ? HOLD_EXIT_CODE : UNKNOWN_EXIT_CODE)

	return lane_chain_stop_cause.cause_of({ stage, exit_code, refusal: chain.refusal })
}

// `check:related (exit: failed)`, with `--join` on the half after the review, whose stage names repeat.
function stop_of(chain: ChainEntry, runs: ReadonlyArray<Resume>): ChainStop | undefined {
	const { stage, reason } = chain
	if (stage === undefined || reason === undefined) return undefined
	const cause = stop_cause_of(chain, stage, reason)

	return {
		cause: `${stage}${chain.join ? JOIN_SUFFIX : ''} (${reason}: ${cause})`,
		is_handover: lane_chain_stop_cause.is_handover(cause),
		wait_ms: wait_ms(chain, runs),
	}
}

function stops_of(
	period: ReadonlyArray<ChainEntry>,
	runs: ReadonlyArray<Resume>,
): Array<ChainStop> {
	return period.flatMap((chain) => stop_of(chain, runs) ?? [])
}

function total(values: ReadonlyArray<number>): number {
	return values.reduce((sum, value) => sum + value, 0)
}

function waits_of(stops: ReadonlyArray<ChainStop>, cause: string): Array<number> {
	return stops
		.filter((stop) => stop.cause === cause)
		.map((stop) => stop.wait_ms)
		.filter((value) => is_number(value))
}

function cause_row(cause: string, stops: ReadonlyArray<ChainStop>): string {
	const waits = waits_of(stops, cause)
	const matching = stops.filter((stop) => stop.cause === cause)

	return lane_stats.to_row([
		cause,
		String(matching.length),
		lane_stage_stats.cell(waits.length === 0 ? undefined : total(waits)),
		lane_stage_stats.cell(lane_stats.median(waits)),
		String(matching.length - waits.length),
		matching.some((stop) => stop.is_handover) ? 'yes' : 'no',
	])
}

// The causes the period saw, the longest total first, so the cause worth removing next leads.
function causes_of(stops: ReadonlyArray<ChainStop>): Array<string> {
	const causes = [...new Set(stops.map((stop) => stop.cause))]

	return causes.toSorted(
		(left, right) => total(waits_of(stops, right)) - total(waits_of(stops, left)),
	)
}

// The period's table: `entries` is the whole ledger, so a run after the window ends a stop in it.
function table(entries: ReadonlyArray<LedgerEntry>, window: StatsWindow): string {
	const stops = stops_of(
		lane_stats.in_window(entries, window).filter(is_chain),
		entries.filter(is_resume),
	)
	const rows = causes_of(stops).map((cause) => cause_row(cause, stops))

	return [
		lane_stats.to_row(COLUMNS),
		lane_stats.to_row(COLUMNS.map(() => '---')),
		...(rows.length === 0 ? [lane_stats.to_row(NONE_ROW)] : rows),
	].join('\n')
}

const lane_chain_stop_stats = { table }

export { lane_chain_stop_stats }
