import { lstatSync } from 'node:fs'
import path from 'node:path'
import { lane_state, type LaneStateRecord } from '#scripts/lane/lane-state'
import { lane_state_record } from '#scripts/lane/lane-state-record'
import { run_board_ended_stamps, type EndedStamps } from './run-board-ended-stamps'

// Every lane record, as `lane_state.read_records` reads them, for the live board's tick.
//
// **A record whose file is unchanged is not re-read**: the records outlive their lanes, so nearly all
// are ended and never written again, yet the board re-read and re-parsed each one every tick
// ([joshuafolkken/kit#7257](https://github.com/joshuafolkken/kit/issues/7257)). A file is unchanged
// when its inode, modified time and size match the last tick's — `stamp_file.replace_stamp` renames a
// new file over the record, so every write moves the inode too.
//
// **The cache is rebuilt from each tick's listing**, so a record removed from disk leaves it at once
// and it never holds more entries than the directory has records.

interface Cached {
	stamp: string
	record: LaneStateRecord | undefined
}

// `'all'`: every record, an ended lane's included; `'open'`: only the lanes not ended.
type RecordScope = 'all' | 'open'

const { record_name } = lane_state_record
const caches = new Map<string, Map<string, Cached>>()
const ended_stamps = new Map<string, EndedStamps>()

function stamp_of(file: string): string | undefined {
	const stats = lstatSync(file, { throwIfNoEntry: false })

	return stats === undefined ? undefined : [stats.ino, stats.mtimeMs, stats.size].join(':')
}

function read_one(file: string, previous: Cached | undefined): Cached | undefined {
	const stamp = stamp_of(file)

	if (stamp === undefined) return undefined
	if (previous?.stamp === stamp) return previous

	return { stamp, record: lane_state_record.read_record_file(file) }
}

// The folder is resolved once a tick: `state_path` makes sure it exists on every call, which across
// every record cost more than the reads the cache saves.
function folder_of(directory: string): string {
	return path.dirname(lane_state.state_path(directory, ''))
}

function refreshed(directory: string, held: ReadonlyMap<string, Cached>): Map<string, Cached> {
	const folder = folder_of(directory)
	const next = new Map<string, Cached>()

	for (const issue of lane_state.recorded_issues(directory)) {
		const file = path.join(folder, record_name(directory, issue))
		const entry = read_one(file, held.get(issue))

		if (entry !== undefined) next.set(issue, entry)
	}

	return next
}

interface OpenRead {
	known: EndedStamps
	ended: Map<string, string>
}

interface RecordRead {
	record: LaneStateRecord | undefined
	is_ended: boolean
}

// The record at `file` and whether it is ended; one `known` ended with this stamp is not read.
function record_at(issue: string, file: string, stamp: string, known: EndedStamps): RecordRead {
	if (known.get(issue) === stamp) return { record: undefined, is_ended: true }

	const record = lane_state_record.read_record_file(file)

	return { record, is_ended: record?.state === 'ended' }
}

// The record at `file` unless it is ended; an ended one's stamp is noted in `ended` instead.
function open_one(issue: string, file: string, read: OpenRead): LaneStateRecord | undefined {
	const stamp = stamp_of(file)

	if (stamp === undefined) return undefined

	const { record, is_ended } = record_at(issue, file, stamp, read.known)

	if (!is_ended) return record

	read.ended.set(issue, stamp)

	return undefined
}

// The ended stamps this process last saw for `directory`, else the ones saved on disk.
function known_of(directory: string): EndedStamps {
	return ended_stamps.get(directory) ?? run_board_ended_stamps.load(directory)
}

// **Only the records not ended are read** (joshuafolkken/kit#9348): an ended record whose file still
// has the stamp it was last seen ended with is skipped unread, as `run-board-ended-stamps.ts` keeps it.
function open_records(directory: string): Array<LaneStateRecord> {
	const folder = folder_of(directory)
	const read: OpenRead = { known: known_of(directory), ended: new Map<string, string>() }
	const records = lane_state
		.recorded_issues(directory)
		.map((issue) => open_one(issue, path.join(folder, record_name(directory, issue)), read))

	run_board_ended_stamps.save(directory, read.known, read.ended)
	ended_stamps.set(directory, read.ended)

	return records.filter((record) => record !== undefined)
}

/**
 * Every lane record of `directory`, re-reading only the files changed since the last call; with
 * `'open'`, only the records not ended, reading none it last saw ended unchanged.
 */
function read_records(directory: string, scope: RecordScope = 'all'): Array<LaneStateRecord> {
	if (scope === 'open') return open_records(directory)

	const next = refreshed(directory, caches.get(directory) ?? new Map<string, Cached>())

	caches.set(directory, next)

	return [...next.values()].flatMap(({ record }) => (record === undefined ? [] : [record]))
}

/** How many records the cache holds for `directory`. */
function cached_count(directory: string): number {
	return caches.get(directory)?.size ?? 0
}

function clear(): void {
	caches.clear()
	ended_stamps.clear()
}

const run_board_records = {
	cached_count,
	clear,
	read_records,
}

export { run_board_records }
