import { constants, copyFileSync, lstatSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { durable_state_cap } from '#scripts/josh/durable-state-cap'
import { durable_state_root } from '#scripts/josh/durable-state-root'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_state_record } from '#scripts/lane/lane-state-record'

// The two upkeep jobs of the durable run-state directory (`durable-state.ts`), each run at most once
// per process per directory rather than on every record lookup.
//
// **A legacy record is copied once per directory.** A run that is going when
// this lands wrote its records to `/tmp`, and reading only the new place would end it as a reboot
// did. Copying on every lookup instead brought back a record a run removed on purpose — an ended
// carry, a stopped launch, a failed ship's result — from the `/tmp` original. The original is left
// in place: a lane or parent still on the code before this change reads `/tmp` until it merges main.
// A copy rather than a rename because `/tmp` is often another filesystem. A record an old-code
// process writes to `/tmp` after the copy is not picked up.
//
// A log not written for two weeks is removed because the common git directory persists across
// reboots, and a log is the only record here that grows without an owner ending it. A note — the
// investigator's saved conclusion — goes the same way: every path that ends its issue without the
// ship's removal would otherwise hand a reopened run stale citations (joshuafolkken/kit#6153).
// **An open lane's dispatch log stays at any age** — a lane parked for two weeks is still the board's
// to read — and the wake log, which every wake writes, is cut at a size instead (`durable-state-cap.ts`,
// joshuafolkken/kit#9358).

const COPIED_MARKER = '.legacy-copied'
const MARKER_MODE = 0o600
const LOG_RETENTION_DAYS = 14
const DAY_MS = 86_400_000
const LOG_SUFFIX = '.log'
const NOTE_SUFFIX = '.md'
// What a record is. A lock or a staged write beside a record carries its prefix but means nothing
// past the process that made it.
const RECORD_SUFFIXES = ['.json', '.jsonl', LOG_SUFFIX, NOTE_SUFFIX] as const
// The records pruned once they have not been written for the retention.
const PRUNED_SUFFIXES = [LOG_SUFFIX, NOTE_SUFFIX] as const
const { LANE_DISPATCH, LANE_STATE, WAKE_LOG } = durable_state_root.PREFIX
// `josh-lane-state-<key>-<issue>.json` and `josh-lane-dispatch-<issue>-<key>.log`.
const STATE_ISSUE_PATTERN = /-(\d+)\.json$/u
const LEADING_ISSUE_PATTERN = /^(\d+)-/u
const ENDED_STATE = 'ended'

interface PruneContext {
	readonly directory: string
	readonly now_ms: number
	readonly records: ReadonlyMap<string, ReadonlyArray<string>>
}

function is_record_name(name: string, prefixes: ReadonlyArray<string>): boolean {
	const has_prefix = prefixes.some((prefix) => name.startsWith(prefix))

	return has_prefix && RECORD_SUFFIXES.some((suffix) => name.endsWith(suffix))
}

function list_names(directory: string): Array<string> {
	try {
		return readdirSync(directory)
	} catch {
		return []
	}
}

function copy_record(from: string, to: string): void {
	try {
		if (!stamp_file.is_own_regular_file(from)) return

		copyFileSync(from, to, constants.COPYFILE_EXCL)
	} catch {
		// Another process wrote it first, or the copy failed; either way nothing is overwritten.
	}
}

function copy_legacy(from: string, to: string, prefixes: ReadonlyArray<string>): void {
	if (from === to) return

	for (const name of list_names(from)) {
		if (is_record_name(name, prefixes)) copy_record(path.join(from, name), path.join(to, name))
	}
}

// The marker is created exclusively, so one process wins the copy. A marker rather than whether
// `mkdirSync` made the directory: a lane on this code can create the shared directory before the run
// that owns the `/tmp` records switches over, and that run still needs its copy.
function claim_copy(directory: string): boolean {
	try {
		writeFileSync(path.join(directory, COPIED_MARKER), '', { flag: 'wx', mode: MARKER_MODE })

		return true
	} catch {
		return false
	}
}

function copy_once(from: string, to: string, prefixes: ReadonlyArray<string>): void {
	if (claim_copy(to)) copy_legacy(from, to, prefixes)
}

function is_stale(target: string, now_ms: number): boolean {
	const age_ms = now_ms - lstatSync(target).mtimeMs

	return age_ms > LOG_RETENTION_DAYS * DAY_MS && stamp_file.is_own_regular_file(target)
}

function prune_log(target: string, now_ms: number, is_kept: () => boolean = () => false): void {
	try {
		if (is_stale(target, now_ms) && !is_kept()) rmSync(target, { force: true })
	} catch {
		// Gone already, or not ours to remove.
	}
}

function is_pruned_name(name: string, prefixes: ReadonlyArray<string>): boolean {
	const is_pruned = PRUNED_SUFFIXES.some((suffix) => name.endsWith(suffix))

	return is_pruned && is_record_name(name, prefixes)
}

function state_issue(name: string): string | undefined {
	if (!name.startsWith(LANE_STATE)) return undefined

	return STATE_ISSUE_PATTERN.exec(name)?.[1]
}

function dispatch_issue(name: string): string | undefined {
	if (!name.startsWith(LANE_DISPATCH)) return undefined

	return LEADING_ISSUE_PATTERN.exec(name.slice(LANE_DISPATCH.length))?.[1]
}

// A record that cannot be read is an open lane: not knowing keeps the log.
function is_open_record(source: string): boolean {
	return lane_state_record.read_record_file(source)?.state !== ENDED_STATE
}

// Each issue's lane-record names, by name alone: a record is read only for a dispatch log already past
// the retention, not on every process's first lookup.
function lane_records(names: ReadonlyArray<string>): ReadonlyMap<string, ReadonlyArray<string>> {
	const records = new Map<string, Array<string>>()

	for (const name of names) {
		const issue = state_issue(name)

		if (issue !== undefined) records.set(issue, [...(records.get(issue) ?? []), name])
	}

	return records
}

// Whether `name` is the dispatch log of a lane whose record says it is not over, or cannot be read.
function is_open_dispatch(context: PruneContext, name: string): boolean {
	const issue = dispatch_issue(name)
	const records = issue === undefined ? [] : (context.records.get(issue) ?? [])

	return records.some((record) => is_open_record(path.join(context.directory, record)))
}

function upkeep_log(context: PruneContext, name: string): void {
	const target = path.join(context.directory, name)

	if (name.startsWith(WAKE_LOG) && !durable_state_cap.is_previous(name)) {
		durable_state_cap.cap_log(target)
	}

	prune_log(target, context.now_ms, () => is_open_dispatch(context, name))
}

function prune_stale_logs(
	directory: string,
	prefixes: ReadonlyArray<string>,
	now_ms: number,
): void {
	const names = list_names(directory)
	const context = { directory, now_ms, records: lane_records(names) }

	for (const name of names) {
		if (is_pruned_name(name, prefixes)) upkeep_log(context, name)
	}
}

const durable_state_migrate = { LOG_RETENTION_DAYS, copy_once, is_record_name, prune_stale_logs }

export { durable_state_migrate }
