import { issue_cite } from '#scripts/issue/issue-cite'
import { run_ship_stage } from '#scripts/run/ship/run-ship-stage'
import { run_ship_stop_cause } from '#scripts/run/ship/run-ship-stop-cause'
import { lane_ledger, type LedgerEntry, type StopEntry, type TestRelatedEntry } from './lane-ledger'
import { lane_stats, type StatsWindow } from './lane-stats'

// `josh lane:stats --red` (joshuafolkken/kit#9978): why CI went red after a ship. Each followup
// `check` stop names the CI job that failed; the job and that issue's `test:related` run (its
// `deferred_files`, the tests a run left to CI) sort it into the three causes the stops were suspected of:
//   selection  a Unit Tests shard failed while `test:related` deferred tests — the deferred ones may
//              be what failed, so a wider selection would have caught it;
//   flaky      a Unit Tests shard failed with nothing deferred — a test the change reaches ran locally,
//              so the red is a load-induced or unrelated failure;
//   not-in-chain  any other check (SonarQube, Checks) — a check the ship's chain does not run.
// The ledger holds no failed test names: `selection` is a candidate, confirmed against the CI log.

const SUMMARY_COLUMNS = ['cause', 'stops', 'issues']
const STOP_COLUMNS = ['issue', 'stopped at', 'failed check', 'cause', 'deferred tests']
const UNIT_PREFIX = 'Unit Tests'
const NO_CHECK = 'none named'
const ISSUE_SEPARATOR = ', '
const NO_RELATED = 'no test:related run'
const SELECTION = 'selection'
const FLAKY = 'flaky'
const NOT_IN_CHAIN = 'not-in-chain'
// A stop recorded before it named its checks: no cause can be read from it.
const UNNAMED = 'unnamed'
const CAUSES = [SELECTION, FLAKY, NOT_IN_CHAIN, UNNAMED] as const
const { STAGE } = run_ship_stage
const { CAUSE } = run_ship_stop_cause

type CiRedCause = (typeof CAUSES)[number]

interface CiRedStop {
	issue: number
	at: string
	check: string
	cause: CiRedCause
	deferred: number | undefined
}

function is_check_stop(entry: LedgerEntry): entry is StopEntry {
	return (
		entry.kind === lane_ledger.KIND.STOP &&
		entry.reason === STAGE.FOLLOWUP &&
		entry.cause === CAUSE.CHECK
	)
}

function is_related(entry: LedgerEntry): entry is TestRelatedEntry {
	return entry.kind === lane_ledger.KIND.TEST_RELATED && entry.issue !== undefined
}

// The issue's last `test:related` run at or before the stop — the selection the shipped change ran.
function related_before(
	related: ReadonlyArray<TestRelatedEntry>,
	{ issue, at }: StopEntry,
): TestRelatedEntry | undefined {
	return related
		.filter((entry) => entry.issue === issue && Date.parse(entry.at) <= Date.parse(at))
		.toSorted((left, right) => Date.parse(right.at) - Date.parse(left.at))[0]
}

function cause_of(check: string, deferred = 0): CiRedCause {
	if (check === NO_CHECK) return UNNAMED
	if (!check.startsWith(UNIT_PREFIX)) return NOT_IN_CHAIN

	return deferred > 0 ? SELECTION : FLAKY
}

// How many tests the run left to CI, `undefined` for a stop whose issue ran no `test:related`.
function deferred_of(run: TestRelatedEntry | undefined): number | undefined {
	if (run === undefined) return undefined

	return run.deferred_files?.length ?? run.deferred ?? 0
}

// One row per failed check of a stop; a stop that named two checks counts once under each.
function stops_of(stop: StopEntry, related: ReadonlyArray<TestRelatedEntry>): Array<CiRedStop> {
	const deferred = deferred_of(related_before(related, stop))

	return (stop.checks ?? [NO_CHECK]).map((check) => ({
		issue: stop.issue,
		at: stop.at,
		check,
		cause: cause_of(check, deferred),
		deferred,
	}))
}

// The window's followup check stops, one row per failed check, in the order they stopped.
function classify(entries: ReadonlyArray<LedgerEntry>, window: StatsWindow): Array<CiRedStop> {
	const related = entries.filter((entry) => is_related(entry))

	return lane_stats
		.in_window(entries, window)
		.filter((entry) => is_check_stop(entry))
		.flatMap((stop) => stops_of(stop, related))
}

function summary_row(cause: CiRedCause, rows: ReadonlyArray<CiRedStop>): string {
	const of_cause = rows.filter((row) => row.cause === cause)
	const issues = [...new Set(of_cause.map((row) => issue_cite.plain_for('terminal', row.issue)))]

	return lane_stats.to_row([cause, String(of_cause.length), issues.join(ISSUE_SEPARATOR)])
}

function stop_row(row: CiRedStop): string {
	return lane_stats.to_row([
		issue_cite.plain_for('terminal', row.issue),
		row.at,
		row.check,
		row.cause,
		row.deferred === undefined ? NO_RELATED : String(row.deferred),
	])
}

function header(columns: ReadonlyArray<string>): Array<string> {
	return [lane_stats.to_row(columns), lane_stats.to_row(columns.map(() => '---'))]
}

// The cause counts, then every stop with the selection it shipped under.
function table(entries: ReadonlyArray<LedgerEntry>, window: StatsWindow): string {
	const rows = classify(entries, window)
	const summary = [...header(SUMMARY_COLUMNS), ...CAUSES.map((cause) => summary_row(cause, rows))]

	return [
		summary.join('\n'),
		[...header(STOP_COLUMNS), ...rows.map((row) => stop_row(row))].join('\n'),
	].join('\n\n')
}

const lane_ci_red = { cause_of, classify, table }

export { lane_ci_red }
export type { CiRedStop }
