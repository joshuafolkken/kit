import {
	closeSync,
	constants,
	existsSync,
	fstatSync,
	openSync,
	readSync,
	statSync,
	truncateSync,
	writeSync,
} from 'node:fs'
import { repository_lock } from '#scripts/git/repository-lock'
import { stamp_file } from '#scripts/josh/stamp-file'
import { atomic_write } from '#scripts/lib/atomic-write'
import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'
import { lane_ledger, type LedgerEntry } from './lane-ledger'
import { lane_ledger_tail } from './lane-ledger-tail'
import { lane_ledger_write } from './lane-ledger-write'
import type { MeasureContext } from './lane-sampler'

// The ledger's records past the retention, moved to an archive beside it (joshuafolkken/kit#7038), so
// the ledger every lane step reads stays a few days long. **Merges stay**: they are a line per lane, and
// the baseline counts them across all time (`lane-baseline.ts`).
//
// **The ledger is replaced by a rename** — the tail reader (`lane-ledger-tail.ts`) reads another inode
// again whole. A descriptor stays open on the old ledger across the rename: bytes landing past the last
// complete line the rotation read are carried into the replacement, and an append that opened the old
// ledger before the rename is read back off that descriptor afterwards and carried too. The archive takes
// its lines in one append before the ledger is replaced, and a replace that throws truncates it back: a
// rotation cut short leaves each record in exactly one file. One rotation at a time, under a lock no
// rotation waits on.
//
// The readers of a lane's history — `josh lane:stats`, the per-issue `lane:net` / `lane:why` /
// `lane:breakdown` / `cost:audit` — read the archive before the ledger (`read_history`). **The archive
// keeps a non-merge record for 30 days** (`lane-ledger-archive-trim.ts`): a per-issue read of an older
// issue, or a `lane:stats --since` reaching past it, sees its merges only.
//
// **A startup span leaves after a day** (joshuafolkken/kit#10021): the spans were three quarters of the
// ledger every josh process parses, and no reader of the repository ledger looks back at them — the
// startup measurement reads a ledger of its own (`backlog-measure-worker.ts`). The rotation and the
// trim apply the same day, so the archive does not fill with them either.

const RETENTION_DAYS = 14
const STARTUP_RETENTION_DAYS = 1
const MS_PER_DAY = 86_400_000
const LEDGER_SUFFIX_PATTERN = /\.jsonl$/u
const ARCHIVE_SUFFIX = '-archive.jsonl'
const LOCK_SUFFIX = '.rotate.lock'
// The writer's own mode and flags (`lane-ledger-write.ts`), which takes one record, not lines of text.
const LEDGER_FILE_MODE = 0o600
const { O_APPEND, O_CREAT, O_NOFOLLOW, O_RDONLY, O_WRONLY } = constants
// eslint-disable-next-line no-bitwise -- POSIX open flags are a bit field; `||` here would be a bug
const APPEND_FLAGS = O_WRONLY | O_APPEND | O_CREAT | O_NOFOLLOW
// eslint-disable-next-line no-bitwise -- POSIX open flags are a bit field; `||` here would be a bug
const READ_FLAGS = O_RDONLY | O_NOFOLLOW
// One claim and no wait: a rotation already holding the lock does this one's work.
const NO_WAIT_MS = 0

const { LINE_SEPARATOR } = lane_ledger_write
const { KIND } = lane_ledger
const record_schema = z.looseObject({ kind: z.string(), at: z.string() })

type ReadContext = Pick<MeasureContext, 'ledger_path'>

// A startup span's own cutoff beside every other non-merge record's.
interface Cutoff {
	readonly record_ms: number
	readonly startup_ms: number
}

interface Partition {
	readonly archived: string
	readonly count: number
	readonly kept: string
}

interface Move extends Partition {
	readonly descriptor: number
	readonly end: number
}

function archive_of(ledger: string): string {
	return `${ledger.replace(LEDGER_SUFFIX_PATTERN, '')}${ARCHIVE_SUFFIX}`
}

function cutoff_at(now_ms: number, retention_days: number): Cutoff {
	return {
		record_ms: now_ms - retention_days * MS_PER_DAY,
		startup_ms: now_ms - STARTUP_RETENTION_DAYS * MS_PER_DAY,
	}
}

// Whether a line holds a record past the cutoff; a malformed line stays, as the reader skips it anyway.
function is_past(line: string, cutoff: Cutoff): boolean {
	const record = record_schema.safeParse(json_value.parse_or_undefined(line)).data

	if (record === undefined || record.kind === KIND.MERGE) return false

	const limit_ms = record.kind === KIND.STARTUP ? cutoff.startup_ms : cutoff.record_ms

	return Date.parse(record.at) < limit_ms
}

// `text` is complete lines only.
function partition(text: string, cutoff: Cutoff): Partition {
	const archived: Array<string> = []
	const kept: Array<string> = []
	const lines = text.split(LINE_SEPARATOR).slice(0, -1)

	for (const line of lines) {
		const side = is_past(line, cutoff) ? archived : kept

		side.push(`${line}${LINE_SEPARATOR}`)
	}

	return { archived: archived.join(''), count: archived.length, kept: kept.join('') }
}

// The bytes the descriptor's file holds past `from`.
function bytes_past(descriptor: number, from: number): Buffer {
	const buffer = Buffer.alloc(Math.max(fstatSync(descriptor).size - from, 0))
	const read = readSync(descriptor, buffer, 0, buffer.length, from)

	return buffer.subarray(0, read)
}

// One `O_APPEND` write to a file this account owns, never through a planted link.
function append_text(target: string, text: Uint8Array): void {
	const descriptor = openSync(target, APPEND_FLAGS, LEDGER_FILE_MODE)

	try {
		if (!stamp_file.is_own_regular_file(target)) {
			throw new Error(`Not an owned regular file: ${target}`)
		}

		writeSync(descriptor, text)
	} finally {
		closeSync(descriptor)
	}
}

function size_of(target: string): number {
	return existsSync(target) ? statSync(target).size : 0
}

// The old ledger's length the replacement carried.
function move(ledger: string, moved: Move): number {
	const archive = archive_of(ledger)
	const previous = size_of(archive)

	append_text(archive, Buffer.from(moved.archived))

	try {
		const landed = bytes_past(moved.descriptor, moved.end)

		atomic_write.replace_file(ledger, Buffer.concat([Buffer.from(moved.kept), landed]), {
			mode: LEDGER_FILE_MODE,
		})

		return moved.end + landed.length
	} catch (error) {
		truncateSync(archive, previous)
		throw error
	}
}

function rotate_open(ledger: string, descriptor: number, cutoff: Cutoff): number {
	const read = bytes_past(descriptor, 0)
	const end = read.lastIndexOf(LINE_SEPARATOR) + 1
	const split = partition(read.toString('utf8', 0, end), cutoff)

	if (split.count === 0) return 0

	const carried = move(ledger, { ...split, descriptor, end })
	const late = bytes_past(descriptor, carried)

	if (late.length > 0) append_text(ledger, late)

	return split.count
}

// The work's count under the ledger's one rotation lock, or 0 when another holder has it — the
// rotation and the archive's trim (`lane-ledger-archive-trim.ts`) never run at once.
function with_rotation_lock(ledger: string, work: () => number): number {
	return repository_lock.with_lock_sync(work, `${ledger}${LOCK_SUFFIX}`, NO_WAIT_MS) ?? 0
}

function rotate_held(ledger: string, cutoff: Cutoff): number {
	const descriptor = openSync(ledger, READ_FLAGS)

	try {
		return rotate_open(ledger, descriptor, cutoff)
	} finally {
		closeSync(descriptor)
	}
}

// The count of records moved: 0 when none is past the retention, the ledger is absent or not this
// account's, or another rotation holds the lock.
function rotate(ledger: string, now_ms: number = Date.now()): number {
	if (!existsSync(ledger) || !stamp_file.is_own_regular_file(ledger)) return 0

	const cutoff = cutoff_at(now_ms, RETENTION_DAYS)

	return with_rotation_lock(ledger, () => rotate_held(ledger, cutoff))
}

// This repository's ledger rotated; a test run has no ledger (`lane_ledger.target`).
async function rotate_target(): Promise<number> {
	const ledger = await lane_ledger.target()

	return ledger === undefined ? 0 : rotate(ledger)
}

// The archive's records, then the ledger's — every entry the ledger held before any rotation.
function history_at(ledger: string): ReadonlyArray<LedgerEntry> {
	return [...lane_ledger.read_entries(archive_of(ledger)), ...lane_ledger.read_entries(ledger)]
}

// joshuafolkken/kit#9494: a window opens a day before its start, so the limit in force when it opens
// (`lane-limit-history.ts`) is still read; a fresh process then parses the window's bytes, not the
// whole ledger and archive.
const WINDOW_LEAD_MS = MS_PER_DAY

// The archive is read only when the ledger's window reaches the file's start: the window may then
// continue into it.
function window_at(ledger: string, from_ms: number): ReadonlyArray<LedgerEntry> {
	const recent = lane_ledger_tail.read_since(ledger, from_ms)

	if (!recent.reached_start) return recent.entries

	return [...lane_ledger_tail.read_since(archive_of(ledger), from_ms).entries, ...recent.entries]
}

function is_limit_before(entry: LedgerEntry, before_ms: number): boolean {
	return entry.kind === 'limit' && Date.parse(entry.at) < before_ms
}

// The window, plus — when no `limit` line is older than its start in what was read, as a run starts
// less often than a day — the last one before it from the whole history, so `lane-limit-history.ts`
// still finds the limit in force when the window opens.
function history_since(ledger: string, since_ms: number): ReadonlyArray<LedgerEntry> {
	const entries = window_at(ledger, since_ms - WINDOW_LEAD_MS)

	if (entries.some((entry) => is_limit_before(entry, since_ms))) return entries

	const opening = history_at(ledger).findLast((entry) => is_limit_before(entry, since_ms))

	return opening === undefined ? entries : [opening, ...entries]
}

// Every entry, or — with `since_ms` — only those from the window's start.
async function read_history(
	context: ReadContext,
	since_ms?: number,
): Promise<ReadonlyArray<LedgerEntry>> {
	const ledger = context.ledger_path ?? (await lane_ledger.target())

	if (ledger === undefined) return []

	return since_ms === undefined ? history_at(ledger) : history_since(ledger, since_ms)
}

const lane_ledger_archive = {
	LEDGER_FILE_MODE,
	STARTUP_RETENTION_DAYS,
	archive_of,
	cutoff_at,
	history_at,
	partition,
	read_history,
	rotate,
	rotate_target,
	with_rotation_lock,
}

export type { Cutoff }
export { lane_ledger_archive }
