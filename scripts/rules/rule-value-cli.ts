#!/usr/bin/env tsx
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cost_transcript, type SessionFile } from '#scripts/cost-runtime/cost-transcript'
import { hook_context } from '#scripts/hooks/hook-context'
import { hook_demoted } from '#scripts/hooks/hook-demoted'
import { hook_ledger } from '#scripts/hooks/hook-ledger'
import { hook_ledger_demote } from '#scripts/hooks/hook-ledger-demote'
import { hook_ledger_read } from '#scripts/hooks/hook-ledger-read'
import { lane_stats_request } from '#scripts/lane/lane-stats-request'
import { stamped_memo } from '#scripts/lib/stamped-memo'
import { delivered_rules } from './delivered-rules'
import { piped_verification_shapes } from './piped-verification-shapes'
import { rule_refusal_loss } from './rule-refusal-loss'
import { rule_rephrase } from './rule-rephrase'
import { rule_value, type RuleReading } from './rule-value'
import { rule_value_cache, type FreshReading } from './rule-value-cache'
import { rule_value_candidates, type LedgerReading } from './rule-value-candidates'
import { rule_value_prose } from './rule-value-prose'
import { rule_value_runs, type RunSummary, type Tally } from './rule-value-runs'
import { rule_value_trend } from './rule-value-trend'

// `josh rule:value` — what each delivered rule earns on the channel that carries it, one row per rule.
// `rule_value.measure` was public but had no caller outside its own test, so
// a rule that never fired stayed invisible until a person thought to measure it. This is that caller:
// it groups every transcript by the run it belongs to — a lane's transcript counted with the parent
// that dispatched it — measures them, and prints the reading.
//
// **It reports and never fails**, exactly as `josh bytes` and `josh lines` do. An environment holding
// no measurable transcript prints `NO_TARGETS` and exits zero rather than erroring, so a fresh
// checkout reads differently from a broken command.

const ARGV_OFFSET = 2
const REFRESH_FLAG = '--refresh'
const FRESH_FLAG = '--fresh'
const PROSE_FLAG = '--prose'
const PERIOD_FLAG = '--period'
const PERIOD_USAGE = 'Usage: josh rule:value --period <days> — a positive number of days'
const CACHED_NOTE = 'cached reading taken at'
const PERCENT_SIGN = '%'
const COLUMN_GAP = '  '
const NO_TARGETS = 'no measurement targets'
// A rule with no `keeps` predicate cannot be scored, so it reads as this rather than as 0% — "never
// kept" is a claim the missing predicate cannot make (`rule-value.ts`).
const UNMEASURED = 'unmeasured'
// A measurable rule no run reached: the denominator is zero, so no rate is taken over it.
const UNREACHED = 'unreached'

// Every run reachable from the working tree — the session's own transcript directory and any lane
// slugs beneath its main checkout — summarized, reading again only the runs whose files moved since
// the stored measurement (`rule-value-runs.ts`). Without a store every run is read.
function gather_summaries(cwd: string): Array<RunSummary> {
	const directories = cost_transcript.transcript_directories(cwd)
	const runs = rule_value_runs.group_by_run(cost_transcript.list_sessions_across(directories))
	const store = rule_value_runs.open(cwd)
	const summaries = rule_value_runs.summaries_of(runs, store ?? stamped_memo.create())

	store?.save()

	return summaries
}

// The runs of the transcripts last written at or after `since_ms`.
function window_runs(cwd: string, since_ms: number): Map<string, Array<SessionFile>> {
	const files = cost_transcript.list_sessions_across(cost_transcript.transcript_directories(cwd))

	return rule_value_runs.group_by_run(files.filter((file) => file.modified_ms >= since_ms))
}

// `--period`: the window's runs read into a memo of its own — the stored per-run counts hold whole
// runs, so a window must neither read nor evict them.
function gather_window(cwd: string, since_ms: number): Array<RunSummary> {
	return rule_value_runs.summaries_of(window_runs(cwd, since_ms), stamped_memo.create())
}

function* summarized(runs: Iterable<ReadonlyArray<string>>): Generator<RunSummary> {
	for (const texts of runs) yield rule_value_runs.summarize(texts)
}

// The id column, wide enough for the longest rule id, so the reading lines up whatever the registry
// holds.
const ID_WIDTH = Math.max(...delivered_rules.MEASURED_RULES.map((rule) => rule.id.length))

function rate_text(reading: RuleReading): string {
	if (!reading.is_measurable) return UNMEASURED

	const rate = rule_value.unaided_rate(reading)

	if (rate === undefined) return UNREACHED

	return `${rate.toString()}${PERCENT_SIGN} unaided`
}

// A count column only where it is non-zero, so the rows of rules it never touched keep their shape.
function optional_column(label: string, value: number): Array<string> {
	return value > 0 ? [`${label} ${value.toString()}`] : []
}

// `rephrased` is the runs where the next call of a refused tool was allowed — the guard's
// false-positive proxy, in the same unit as `refused` (`rule-rephrase.ts`).
function row(reading: RuleReading, rephrased = 0): string {
	const id = reading.id.padEnd(ID_WIDTH)
	const reached = `reached ${reading.sessions.toString()}`
	const refused = `refused ${reading.refusals.toString()}`
	const rewritten = optional_column('rewritten', reading.rewrites)

	return [
		id,
		reached,
		rate_text(reading),
		refused,
		...rewritten,
		...optional_column('rephrased', rephrased),
	].join(COLUMN_GAP)
}

// `candidates` is set only where something measurable was found, so `NO_TARGETS` stays the whole answer.
interface Rendered {
	table: string
	candidates?: string
}

// The measured-only sections: each rule's verdict, the refusal shapes and each rule's refusal loss,
// largest first (`rule-refusal-loss.ts`). Like the verdicts, the loss list is not cached. `ledger` is
// read on `--period` only; without it demote is unmeasured (`rule-value-candidates.ts`).
function extra_sections(tally: Tally, ledger?: LedgerReading): string {
	const evidence = { ...tally, ledger }
	const verdicts = rule_value_candidates.render(rule_value_candidates.judge(evidence), evidence)
	const sections = [
		`${verdicts}\n${piped_verification_shapes.render(tally.shapes)}`,
		rule_refusal_loss.render(tally.losses, ID_WIDTH),
	]

	return sections.filter((section) => section !== undefined).join('\n\n')
}

// The reading as text, or `NO_TARGETS` when nothing measurable was found — never an empty output that
// would read as a broken command.
function render_summaries(summaries: Iterable<RunSummary>, ledger?: LedgerReading): Rendered {
	const tally = rule_value_runs.tally(summaries)

	if (tally.runs === 0) return { table: NO_TARGETS }

	return {
		table: tally.readings
			.map((reading) => row(reading, rule_rephrase.rephrased_of(reading.id, tally.rephrased)))
			.join('\n'),
		candidates: extra_sections(tally, ledger),
	}
}

// The same reading from each run's texts, every run read.
function render_parts(runs: Iterable<ReadonlyArray<string>>): Rendered {
	return render_summaries(summarized(runs))
}

function render(runs: Iterable<ReadonlyArray<string>>): string {
	return render_parts(runs).table
}

// The cached table and when it was taken. The cache holds the table alone, so the line names the flag
// that measures now for the verdicts too.
function cached_text(fresh: FreshReading): string {
	const taken_at = fresh.taken_at.toISOString()

	return `${fresh.text.trimEnd()}\n\n${CACHED_NOTE} ${taken_at} — ${FRESH_FLAG} to measure now, with verdicts`
}

function print_summaries(summaries: Iterable<RunSummary>, ledger?: LedgerReading): void {
	const { table, candidates } = render_summaries(summaries, ledger)

	process.stdout.write(`${[table, candidates].filter(Boolean).join('\n\n')}\n`)
}

function print_measured(cwd: string): void {
	print_summaries(gather_summaries(cwd))
}

function period_days_of(argv: ReadonlyArray<string>): number | undefined {
	return lane_stats_request.positive(argv[argv.indexOf(PERIOD_FLAG) + 1])
}

// The start of the `--period` window, or `undefined` when its value is not a positive number of days.
function period_since(argv: ReadonlyArray<string>): number | undefined {
	const period_days = period_days_of(argv)

	return period_days === undefined
		? undefined
		: hook_ledger_read.period_start(period_days, new Date())
}

// The hook ledger over the period: every rule id it refused under and the ones `hook:ledger --demote`
// names, less those `.josh/hook-demoted.json` already demotes — a demotion already applied is no
// verdict left to act on. Unreadable with no ledger — outside a repository, or under a test run
// (`hook-ledger.ts`).
async function read_ledger(period_days: number, cwd: string): Promise<LedgerReading> {
	const directory = hook_ledger.ledger_directory({ ...hook_context.from_process(), cwd })

	if (directory === undefined) return rule_value_candidates.LEDGER_UNREADABLE

	const lines = await hook_ledger_read.read_lines(directory, period_days, new Date())
	const candidates = await hook_ledger_demote.candidates_of(lines)
	const applied = hook_demoted.read_rules(path.join(cwd, hook_demoted.DEMOTED_FILE))
	const demoted = new Set(candidates.filter((rule) => !applied.has(rule)))

	return { days: period_days, rules: lines.map((line) => line.rule), demoted, applied }
}

function refuse(usage: string): number {
	process.stderr.write(`${usage}\n`)

	return 1
}

// The cache holds the all-time reading, so a period always measures and never stores. The period is
// the one path that reads the hook ledger, which is read by days, for the demote verdict.
async function print_period(argv: ReadonlyArray<string>, cwd: string): Promise<number> {
	const period_days = period_days_of(argv)

	if (period_days === undefined) return refuse(PERIOD_USAGE)

	const since_ms = hook_ledger_read.period_start(period_days, new Date())
	const ledger = await read_ledger(period_days, cwd)

	print_summaries(gather_window(cwd, since_ms), ledger)

	return 0
}

// `--weekly` reads every transcript unless `--period` narrows it.
function weekly_since(argv: ReadonlyArray<string>): number | undefined {
	return argv.includes(PERIOD_FLAG) ? period_since(argv) : 0
}

// Like `--period`, the trend always measures and never touches the cache (`rule-value-trend.ts`).
function print_weekly(argv: ReadonlyArray<string>, cwd: string): number {
	const ids = rule_value_trend.requested_ids(argv)

	if (ids === undefined) return refuse(rule_value_trend.WEEKLY_USAGE)

	const since_ms = weekly_since(argv)

	if (since_ms === undefined) return refuse(PERIOD_USAGE)

	const weeks = rule_value_trend.tallies(window_runs(cwd, since_ms))

	process.stdout.write(`${rule_value_trend.render(weeks, ids) ?? NO_TARGETS}\n`)

	return 0
}

function print_reading(argv: ReadonlyArray<string>, cwd: string): void {
	const fresh = argv.includes(FRESH_FLAG) ? undefined : rule_value_cache.read_fresh(cwd)

	if (fresh === undefined) print_measured(cwd)
	else process.stdout.write(`${cached_text(fresh)}\n`)
}

// `--prose` reads the documents instead of the transcripts: every prose rule and whether a registered
// row enforces it (`rule-value-prose.ts`).
function print_prose(cwd: string): void {
	process.stdout.write(`${rule_value_prose.render(rule_value_prose.audit(cwd))}\n`)
}

function print_transcripts(argv: ReadonlyArray<string>, cwd: string): void {
	if (argv.includes(REFRESH_FLAG)) {
		rule_value_cache.store(render_summaries(gather_summaries(cwd)).table, cwd)
	} else print_reading(argv, cwd)
}

async function print_windowed(argv: ReadonlyArray<string>, cwd: string): Promise<number> {
	if (argv.includes(rule_value_trend.WEEKLY_FLAG)) return print_weekly(argv, cwd)
	if (argv.includes(PERIOD_FLAG)) return await print_period(argv, cwd)

	print_transcripts(argv, cwd)

	return 0
}

// `--refresh` is the detached measurement the `backlogrun` loop head starts: the table goes to the
// cache `backlog:offer` prints from, never to stdout (`rule-value-cache.ts`). The verdicts are read
// when a rule is retired, not at the loop head, so they print to stdout only and the cache keeps its
// shape. Bare, a reading cached inside the refresh interval is printed instead of measuring again —
// the measurement re-reads every transcript and takes minutes (joshuafolkken/kit#5186); `--fresh`
// measures regardless. `--period <days>` counts only the transcripts of that trailing window, and
// reads the hook ledger over it for the demote verdict;
// `--weekly <rule-id>...` prints those rules week by week, inside that window when one is given.
async function run_rule_value(
	argv: ReadonlyArray<string> = [],
	cwd: string = process.cwd(),
): Promise<number> {
	if (argv.includes(PROSE_FLAG)) print_prose(cwd)
	else return await print_windowed(argv, cwd)

	return 0
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	process.exitCode = await run_rule_value(process.argv.slice(ARGV_OFFSET))
}

const rule_value_cli = {
	render,
	render_parts,
	render_summaries,
	row,
	run_rule_value,
	CACHED_NOTE,
	NO_TARGETS,
	PERIOD_USAGE,
	UNMEASURED,
	UNREACHED,
}

export { rule_value_cli }
