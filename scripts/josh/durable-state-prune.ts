import { lstatSync, rmSync } from 'node:fs'
import path from 'node:path'
import { durable_state_cap } from '#scripts/josh/durable-state-cap'
import { durable_state_migrate } from '#scripts/josh/durable-state-migrate'
import { durable_state_root } from '#scripts/josh/durable-state-root'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_state_record } from '#scripts/lane/lane-state-record'

// The age prune of the durable run-state directory (`durable-state.ts`), run once per process per
// directory rather than on every record lookup. The common git directory persists across reboots, so a
// record no owner removes is removed here once it has not been written for its retention.
//
// **A log or a note goes after two weeks unwritten** — a note, the investigator's saved conclusion,
// would otherwise hand a reopened run stale citations (joshuafolkken/kit#6153). **An open lane's dispatch
// log stays at any age** — a lane parked for two weeks is still the board's to read — and the wake log
// and the hand-off ledger, which their owners keep writing, are cut at a size instead
// (`durable-state-cap.ts`, joshuafolkken/kit#9358).
//
// **A per-issue record goes once its lane is over** (joshuafolkken/kit#9375): an ended lane's state after
// 30 days unwritten — twice the log retention, so a reopened lane still finds its record — and a
// hand-off's child list after two weeks unless its lane is open, so a relaunch
// still names the workflow it was handed. The board's ended-stamp cache goes after two weeks: a missing
// one is read again. A record that cannot be read is an open lane: not knowing keeps it.
//
// **A ship's result and a lane's plan go the same way** (joshuafolkken/kit#9388): only a failed launch
// removes its result, and a plan its lane yielded on waits for a next lane that may never come. A result
// goes after two weeks unwritten — its readers read it while the lane is open, and `run:repair` reads a
// missing one as a ship that ended — and a plan after 30 days, each kept while its lane is open.

// **A review round record goes after 90 days unwritten** (joshuafolkken/kit#9509) — three times the
// longest period `review:findings` was ever asked for, so the analysis it feeds stays whole.

const LOG_RETENTION_DAYS = 14
const ENDED_LANE_RETENTION_DAYS = 30
const REVIEW_RECORD_RETENTION_DAYS = 90
const DAY_MS = 86_400_000
const PRUNED_SUFFIXES = ['.log', '.md', '.tsv'] as const
const JSON_SUFFIX = '.json'
const { HANDOFF_CHILD, HANDOFF_LEDGER, LANE_DISPATCH, LANE_ENDED, LANE_STATE, WAKE_LOG } =
	durable_state_root.PREFIX
const { LANE_PLAN, REVIEW_RECORD, SHIP_RESULT } = durable_state_root.PREFIX
const CAPPED_PREFIXES = [WAKE_LOG, HANDOFF_LEDGER] as const
// `josh-lane-state-<key>-<issue>.json`, `josh-run-handoff-child-<key>-<issue>.json`,
// `josh-lane-plan-<key>-<issue>.json`, and `josh-lane-dispatch-<issue>-<key>.log`,
// `josh-ship-result-<issue>-<key>.json`.
const TRAILING_ISSUE_PATTERN = /-(\d+)\.json$/u
const LEADING_ISSUE_PATTERN = /^(\d+)-/u
const ENDED_STATE = 'ended'

interface PruneContext {
	readonly directory: string
	readonly now_ms: number
	readonly records: ReadonlyMap<string, ReadonlyArray<string>>
}

// How long a kind of record lives unwritten, and what keeps one past that.
interface PruneRule {
	readonly days: number
	readonly is_kept: (context: PruneContext, name: string) => boolean
}

function trailing_issue(name: string, prefix: string): string | undefined {
	if (!name.startsWith(prefix)) return undefined

	return TRAILING_ISSUE_PATTERN.exec(name)?.[1]
}

function leading_issue(name: string, prefix: string): string | undefined {
	if (!name.startsWith(prefix)) return undefined

	return LEADING_ISSUE_PATTERN.exec(name.slice(prefix.length))?.[1]
}

function is_open_record(source: string): boolean {
	return lane_state_record.read_record_file(source)?.state !== ENDED_STATE
}

// Each issue's lane-record names, by name alone: a record is read only for a record already past its
// retention, not on every process's first lookup.
function lane_records(names: ReadonlyArray<string>): ReadonlyMap<string, ReadonlyArray<string>> {
	const records = new Map<string, Array<string>>()

	for (const name of names) {
		const issue = trailing_issue(name, LANE_STATE)

		if (issue !== undefined) records.set(issue, [...(records.get(issue) ?? []), name])
	}

	return records
}

// Whether `issue` has a lane record that says it is not over, or cannot be read.
function is_open_lane(context: PruneContext, issue: string | undefined): boolean {
	const records = issue === undefined ? [] : (context.records.get(issue) ?? [])

	return records.some((record) => is_open_record(path.join(context.directory, record)))
}

function keeps_open_dispatch(context: PruneContext, name: string): boolean {
	return is_open_lane(context, leading_issue(name, LANE_DISPATCH))
}

function keeps_open_ship(context: PruneContext, name: string): boolean {
	return is_open_lane(context, leading_issue(name, SHIP_RESULT))
}

function keeps_open_handoff(context: PruneContext, name: string): boolean {
	return is_open_lane(context, trailing_issue(name, HANDOFF_CHILD))
}

function keeps_open_plan(context: PruneContext, name: string): boolean {
	return is_open_lane(context, trailing_issue(name, LANE_PLAN))
}

function keeps_unended_state(context: PruneContext, name: string): boolean {
	return is_open_record(path.join(context.directory, name))
}

function never_kept(): boolean {
	return false
}

const LOG_RULE: PruneRule = { days: LOG_RETENTION_DAYS, is_kept: keeps_open_dispatch }
// The text records whose retention is not the log's.
const TEXT_RULES: ReadonlyArray<readonly [string, PruneRule]> = [
	[REVIEW_RECORD, { days: REVIEW_RECORD_RETENTION_DAYS, is_kept: never_kept }],
]
// The JSON records pruned; every other one is removed by its owner or stays one per repository.
const RECORD_RULES: ReadonlyArray<readonly [string, PruneRule]> = [
	[LANE_STATE, { days: ENDED_LANE_RETENTION_DAYS, is_kept: keeps_unended_state }],
	[LANE_ENDED, { days: LOG_RETENTION_DAYS, is_kept: never_kept }],
	[HANDOFF_CHILD, { days: LOG_RETENTION_DAYS, is_kept: keeps_open_handoff }],
	[SHIP_RESULT, { days: LOG_RETENTION_DAYS, is_kept: keeps_open_ship }],
	[LANE_PLAN, { days: ENDED_LANE_RETENTION_DAYS, is_kept: keeps_open_plan }],
]

function prefixed_rule(
	name: string,
	rules: ReadonlyArray<readonly [string, PruneRule]>,
): PruneRule | undefined {
	return rules.find(([prefix]) => name.startsWith(prefix))?.[1]
}

function rule_of(name: string, prefixes: ReadonlyArray<string>): PruneRule | undefined {
	if (!durable_state_migrate.is_record_name(name, prefixes)) return undefined

	if (PRUNED_SUFFIXES.some((suffix) => name.endsWith(suffix))) {
		return prefixed_rule(name, TEXT_RULES) ?? LOG_RULE
	}

	if (!name.endsWith(JSON_SUFFIX)) return undefined

	return prefixed_rule(name, RECORD_RULES)
}

function is_stale(target: string, now_ms: number, days: number): boolean {
	const age_ms = now_ms - lstatSync(target).mtimeMs

	return age_ms > days * DAY_MS && stamp_file.is_own_regular_file(target)
}

function remove_stale(context: PruneContext, name: string, rule: PruneRule): void {
	const target = path.join(context.directory, name)

	try {
		if (is_stale(target, context.now_ms, rule.days) && !rule.is_kept(context, name)) {
			rmSync(target, { force: true })
		}
	} catch {
		// Gone already, or not ours to remove.
	}
}

function cap(context: PruneContext, name: string): void {
	const is_capped = CAPPED_PREFIXES.some((prefix) => name.startsWith(prefix))

	if (is_capped && !durable_state_cap.is_previous(name)) {
		durable_state_cap.cap_log(path.join(context.directory, name))
	}
}

function prune_stale(directory: string, prefixes: ReadonlyArray<string>, now_ms: number): void {
	const names = durable_state_migrate.list_names(directory)
	const context = { directory, now_ms, records: lane_records(names) }

	for (const name of names) {
		const rule = rule_of(name, prefixes)

		if (rule === undefined) continue

		cap(context, name)
		remove_stale(context, name, rule)
	}
}

const durable_state_prune = {
	ENDED_LANE_RETENTION_DAYS,
	LOG_RETENTION_DAYS,
	REVIEW_RECORD_RETENTION_DAYS,
	prune_stale,
}

export { durable_state_prune }
