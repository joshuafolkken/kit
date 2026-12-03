import { lstat, readdir, unlink } from 'node:fs/promises'
import path from 'node:path'
import { usage_state_path } from '#scripts/usage/usage-state-path'
import { run_board_sound_name } from './run-board-sound-name'

// The sound cache pruned of the files no board has used for a while. The cache directory is shared by
// every repository and kit version on the machine, so a file is judged by its age alone, never by
// whether this kit still names it: a reused file has its modification time moved to the moment of use
// (`run-board-sound-wav.ts` → `used`), so a file untouched for 30 days is one nothing played (`run-board-sound-name.ts` → `is_stale`).
// Past `MAX_BYTES`, the least recently used go too (`over_budget`), and a write's staging file a day
// old (`is_left_behind`). Only regular files directly in the directory whose names have the cache's own
// shape, or a staging file's for one, are deleted.
//
// A live board starts it once and lets it go (`run-board-cli.ts`): every step is an asynchronous call
// run off the thread, so the frames draw between them, and one start looks at no more than `MAX_FILES`
// cache files — the size budget is judged among them — and as many staging files.

const { IN_USE_MS, is_cache_file } = run_board_sound_name
const MAX_FILES = 5000
// The most the cache keeps, in bytes: room for about ten builds' sounds.
const MAX_BYTES = 256_000_000

// A write's staging file (`atomic-write.ts`): its target's name, the writer's process id, a UUID and
// `.tmp`. A writer that exits between the write and the rename leaves it.
const STAGING = /^(?<target>.+)\.\d+\.[\da-f-]{36}\.tmp$/u

// Whether a file last modified at `used_ms` is old enough by `now_ms` to delete.
type IsOld = (used_ms: number, now_ms: number) => boolean

// A staging file is written and renamed by one synchronous call: one a day old was left by a writer
// that ended between the two, never one a live writer can still rename.
function is_left_behind(used_ms: number, now_ms: number): boolean {
	return used_ms < now_ms - IN_USE_MS
}

// `file` deleted where it is a regular file old enough by `is_old`; false where it is not, or cannot be
// read or deleted. A cache file goes unused for 30 days (`run-board-sound-name.ts`, the rule a
// browser's store prunes by too).
async function pruned(file: string, now_ms: number, is_old: IsOld): Promise<boolean> {
	try {
		const stats = await lstat(file)

		if (!stats.isFile() || !is_old(stats.mtimeMs, now_ms)) return false
		await unlink(file)

		return true
	} catch {
		return false
	}
}

function is_staging(name: string): boolean {
	const target = STAGING.exec(name)?.groups?.['target']

	return target !== undefined && is_cache_file(target)
}

// The cache files and the staging files in `directory`, at most `MAX_FILES` of each; none where it
// cannot be read.
interface Listing {
	cache: Array<string>
	staging: Array<string>
}

async function names_in(directory: string): Promise<Array<string>> {
	try {
		return await readdir(directory)
	} catch {
		return []
	}
}

async function listing_of(directory: string): Promise<Listing> {
	const names = await names_in(directory)

	function of(is_kind: (name: string) => boolean): Array<string> {
		return names
			.filter((name) => is_kind(name))
			.slice(0, MAX_FILES)
			.map((name) => path.join(directory, name))
	}

	return { cache: of(is_cache_file), staging: of(is_staging) }
}

// A cache file's size and last use; none where it is not a regular file or cannot be read.
interface Kept {
	file: string
	bytes: number
	used_ms: number
}

async function kept_of(file: string): Promise<Kept | undefined> {
	try {
		const stats = await lstat(file)

		return stats.isFile() ? { file, bytes: stats.size, used_ms: stats.mtimeMs } : undefined
	} catch {
		return undefined
	}
}

// The files past `MAX_BYTES` once the most recently used are counted first: each build names every
// sound anew and its board prepares every theme (`run-board-sound-prepare-thread.ts`), so an age alone
// lets builds pile up. A file used within `IN_USE_MS` is never one of them: every running board,
// whichever build it is on, touches each file it plays at least that often and trusts a file it
// touched for that long unasked (`run-board-sound-store.ts` → `is_kept`), so no board loses a file in
// the middle of its use, and two boards on different builds never delete each other's — the cache
// runs over its budget by what the last day used instead.
function over_budget(kept: ReadonlyArray<Kept>, now_ms: number, max_bytes: number): Array<string> {
	const newest = kept.toSorted((left, right) => right.used_ms - left.used_ms)
	let total = 0

	return newest
		.filter((entry) => {
			total += entry.bytes

			return total > max_bytes && entry.used_ms < now_ms - IN_USE_MS
		})
		.map((entry) => entry.file)
}

async function removed(file: string): Promise<boolean> {
	try {
		await unlink(file)

		return true
	} catch {
		return false
	}
}

// Each of `files` deleted where `is_old` by `now_ms`; whether each was.
async function each_pruned(
	files: ReadonlyArray<string>,
	now_ms: number,
	is_old: IsOld,
): Promise<Array<boolean>> {
	return await Promise.all(files.map(async (file) => await pruned(file, now_ms, is_old)))
}

// The cache files of `fresh` past the size budget deleted; whether each cut was.
async function capped(
	fresh: ReadonlyArray<string>,
	now_ms: number,
	max_bytes: number,
): Promise<Array<boolean>> {
	const left = await Promise.all(fresh.map(async (file) => await kept_of(file)))
	const trimmed = over_budget(
		left.filter((entry) => entry !== undefined),
		now_ms,
		max_bytes,
	)

	return await Promise.all(trimmed.map(async (file) => await removed(file)))
}

// The stale cache files in `directory` deleted, then the least recently used past the size budget —
// judged among the `MAX_FILES` cache files a start looks at, so a directory of more holds more than the
// budget until the age pass brings it under that count — and the staging files writers left behind,
// each by its own asynchronous calls; how many were.
async function prune(
	directory = usage_state_path.sounds(),
	now_ms = Date.now(),
	max_bytes = MAX_BYTES,
): Promise<number> {
	const { cache, staging } = await listing_of(directory)
	const aged = await each_pruned(cache, now_ms, run_board_sound_name.is_stale)
	const cut = await capped(
		cache.filter((_, index) => aged[index] !== true),
		now_ms,
		max_bytes,
	)
	const left_behind = await each_pruned(staging, now_ms, is_left_behind)

	return [...aged, ...cut, ...left_behind].filter(Boolean).length
}

// The pruning started and let go: it never holds or fails the board.
function start(directory?: string): void {
	void prune(directory)
}

const run_board_sound_prune = { MAX_BYTES, prune, start }

export { run_board_sound_prune }
