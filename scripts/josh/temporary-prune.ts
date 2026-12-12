import { lstatSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { durable_state_migrate } from '#scripts/josh/durable-state-migrate'
import { durable_state_prune } from '#scripts/josh/durable-state-prune'

// The age and size prune of the repository's `.josh/tmp/` (joshuafolkken/kit#9379), run from the same
// entry as the run-state prune (`durable-state.ts`). Nothing removed the hand-off directories, the
// `scratch:path` bodies or the hand-made `scratch/` folders, and the main checkout's grew without bound.
//
// **An entry goes after two weeks unwritten** — a running hand-off child or session keeps writing its
// directory, so its time is what says it is in use. **What a later run reads back stays at any age**:
// `run:cut --handoff`'s `handoff-<N>.json`, the size approval a requeued child reads, the board's exit
// record and the bounded checks' results. **`bash-revert/` keeps a reverted copy 30 days**, the hook's
// recovery copy outliving the logs. **`scratch/` is also capped in size** — a few videos there filled
// it inside two weeks (#9379) — oldest first, never touching what was written in the last day.
//
// The scan is a listing and an `lstat` per entry, the scratch sizes a walk of `scratch/` alone, and it
// runs at most once an hour per checkout. A symbolic link is removed as a link, never followed.

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const MS_PER_SECOND = 1000
const BASH_REVERT_RETENTION_DAYS = 30
const SCRATCH_CAP_BYTES = 536_870_912
const STAMP_NAME = '.josh-tmp-pruned'
const SCRATCH = 'scratch'
const BASH_REVERT = 'bash-revert'
// `run-board-exit-store.ts`, `run-board-serve-bundle.ts` (the project's web board build),
// `run-wait-cli.ts`, `run-cut-handoff.ts` and `backlog-triage-approval.ts`.
const KEPT_NAMES: ReadonlySet<string> = new Set([
	'run-board-exit.json',
	'board-web',
	'bounded-check',
	STAMP_NAME,
	SCRATCH,
	BASH_REVERT,
])
const KEPT_PATTERNS: ReadonlyArray<RegExp> = [/^handoff-\d+\.json$/u, /^size-approval-\d+\.json$/u]

interface Entry {
	readonly target: string
	readonly mtime_ms: number
}

interface SizedEntry extends Entry {
	readonly bytes: number
}

function entries(directory: string): Array<Entry> {
	const found: Array<Entry> = []

	for (const name of durable_state_migrate.list_names(directory)) {
		const target = path.join(directory, name)

		try {
			found.push({ target, mtime_ms: lstatSync(target).mtimeMs })
		} catch {
			// Removed between the listing and the stat.
		}
	}

	return found
}

function remove(target: string): void {
	try {
		rmSync(target, { recursive: true, force: true })
	} catch {
		// Not ours to remove; the next prune tries again.
	}
}

// Removes every entry last written before `cutoff_ms` and answers the rest.
function remove_older<T extends Entry>(found: ReadonlyArray<T>, cutoff_ms: number): Array<T> {
	const survivors: Array<T> = []

	for (const entry of found) {
		if (entry.mtime_ms < cutoff_ms) remove(entry.target)
		else survivors.push(entry)
	}

	return survivors
}

function is_kept(target: string): boolean {
	const name = path.basename(target)

	return KEPT_NAMES.has(name) || KEPT_PATTERNS.some((pattern) => pattern.test(name))
}

interface Visited {
	readonly bytes: number
	readonly mtime_ms: number
	readonly inner: ReadonlyArray<string>
}

// One path's own bytes and time, and the paths inside it when it is a directory (never a link's target).
function visit(target: string): Visited {
	try {
		const stats = lstatSync(target)

		if (!stats.isDirectory()) return { bytes: stats.size, mtime_ms: stats.mtimeMs, inner: [] }

		const inner = durable_state_migrate.list_names(target).map((name) => path.join(target, name))

		return { bytes: 0, mtime_ms: stats.mtimeMs, inner }
	} catch {
		return { bytes: 0, mtime_ms: 0, inner: [] }
	}
}

// The bytes beneath `target` and its newest write anywhere inside — a folder whose files alone changed
// keeps its own time, so its age is that of its newest file. One removed mid-walk counts as nothing.
function measure(target: string): SizedEntry {
	const pending = [target]
	let bytes = 0
	let mtime_ms = 0

	for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
		const seen = visit(next)

		bytes += seen.bytes
		mtime_ms = Math.max(mtime_ms, seen.mtime_ms)
		pending.push(...seen.inner)
	}

	return { target, bytes, mtime_ms }
}

function by_age(left: Entry, right: Entry): number {
	return left.mtime_ms - right.mtime_ms
}

// Removes the oldest entries until the total is within `cap_bytes`; one written since `recent_ms` stays.
function cap_size(sized: ReadonlyArray<SizedEntry>, cap_bytes: number, recent_ms: number): void {
	let total = sized.reduce((sum, entry) => sum + entry.bytes, 0)

	for (const entry of sized.toSorted(by_age)) {
		if (total <= cap_bytes || entry.mtime_ms >= recent_ms) return

		remove(entry.target)
		total -= entry.bytes
	}
}

function retention_cutoff(now_ms: number, days = durable_state_prune.LOG_RETENTION_DAYS): number {
	return now_ms - days * DAY_MS
}

function prune_scratch(directory: string, now_ms: number, cap_bytes: number): void {
	const names = durable_state_migrate.list_names(directory)
	const sized = names.map((name) => measure(path.join(directory, name)))
	const survivors = remove_older(sized, retention_cutoff(now_ms))

	cap_size(survivors, cap_bytes, now_ms - DAY_MS)
}

// Whether the last prune of this directory is an hour old or more — a missing stamp is due.
function is_due(directory: string, now_ms: number): boolean {
	try {
		return now_ms - lstatSync(path.join(directory, STAMP_NAME)).mtimeMs >= HOUR_MS
	} catch {
		return true
	}
}

function stamp(directory: string, now_ms: number): boolean {
	const target = path.join(directory, STAMP_NAME)
	const seconds = now_ms / MS_PER_SECOND

	try {
		writeFileSync(target, '')
		utimesSync(target, seconds, seconds)
	} catch {
		return false
	}

	return true
}

// Removes the copies in `<directory>/bash-revert/` last written over 30 days before `now_ms` — `directory`
// is a checkout's `.josh/tmp` (the old place) or the run-state directory the hook writes to now (#9641).
function prune_bash_revert(directory: string, now_ms: number): void {
	const bash_revert = path.join(directory, BASH_REVERT)

	remove_older(entries(bash_revert), retention_cutoff(now_ms, BASH_REVERT_RETENTION_DAYS))
}

// Prunes `directory` (a checkout's `.josh/tmp`) as of `now_ms`; a missing directory is left alone.
function prune(directory: string, now_ms: number, cap_bytes = SCRATCH_CAP_BYTES): void {
	if (!is_due(directory, now_ms) || !stamp(directory, now_ms)) return

	const top = entries(directory).filter((entry) => !is_kept(entry.target))

	remove_older(top, retention_cutoff(now_ms))
	prune_bash_revert(directory, now_ms)
	prune_scratch(path.join(directory, SCRATCH), now_ms, cap_bytes)
}

const temporary_prune = { BASH_REVERT_RETENTION_DAYS, STAMP_NAME, prune, prune_bash_revert }

export { temporary_prune }
