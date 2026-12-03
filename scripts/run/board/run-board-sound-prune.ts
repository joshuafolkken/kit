import { lstat, readdir, unlink } from 'node:fs/promises'
import path from 'node:path'
import { usage_state_path } from '#scripts/usage/usage-state-path'
import { run_board_sound_name } from './run-board-sound-name'

// The sound cache pruned of the files no board has used for a while. The cache directory is shared by
// every repository and kit version on the machine, so a file is judged by its age alone, never by
// whether this kit still names it: a reused file has its modification time moved to the moment of use
// (`run-board-sound-wav.ts` → `used`), so a file untouched for 30 days is one nothing played (`run-board-sound-name.ts` → `is_stale`).
// Past `MAX_BYTES`, the least recently used go too (`over_budget`). Only regular files directly in the
// directory whose names have the cache's own shape are deleted.
//
// A live board starts it once and lets it go (`run-board-cli.ts`): every step is an asynchronous call
// run off the thread, so the frames draw between them, and one start looks at no more than `MAX_FILES`
// files.

const { IN_USE_MS, is_cache_file } = run_board_sound_name
const MAX_FILES = 5000
// The most the cache keeps, in bytes: room for about ten builds' sounds.
const MAX_BYTES = 256_000_000

// Whether `file` is a regular file gone unused long enough by `now_ms` (`run-board-sound-name.ts`,
// the rule a browser's store prunes by too).
async function is_stale(file: string, now_ms: number): Promise<boolean> {
	const stats = await lstat(file)

	return stats.isFile() && run_board_sound_name.is_stale(stats.mtimeMs, now_ms)
}

// `file` deleted where it is stale; false where it is fresh or cannot be read or deleted.
async function pruned(file: string, now_ms: number): Promise<boolean> {
	try {
		if (!(await is_stale(file, now_ms))) return false
		await unlink(file)

		return true
	} catch {
		return false
	}
}

// The cache files in `directory` (at most `MAX_FILES`); none where it cannot be read.
async function cache_files(directory: string): Promise<Array<string>> {
	try {
		const names = await readdir(directory)

		return names
			.filter((name) => is_cache_file(name))
			.slice(0, MAX_FILES)
			.map((name) => path.join(directory, name))
	} catch {
		return []
	}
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

// The stale cache files in `directory` deleted, then the least recently used past the size budget,
// each by its own asynchronous calls; how many were.
async function prune(
	directory = usage_state_path.sounds(),
	now_ms = Date.now(),
	max_bytes = MAX_BYTES,
): Promise<number> {
	const files = await cache_files(directory)
	const aged = await Promise.all(files.map(async (file) => await pruned(file, now_ms)))
	const fresh = files.filter((_, index) => aged[index] !== true)
	const left = await Promise.all(fresh.map(async (file) => await kept_of(file)))
	const trimmed = over_budget(
		left.filter((entry) => entry !== undefined),
		now_ms,
		max_bytes,
	)
	const cut = await Promise.all(trimmed.map(async (file) => await removed(file)))

	return [...aged, ...cut].filter(Boolean).length
}

// The pruning started and let go: it never holds or fails the board.
function start(directory?: string): void {
	void prune(directory)
}

const run_board_sound_prune = { MAX_BYTES, prune, start }

export { run_board_sound_prune }
