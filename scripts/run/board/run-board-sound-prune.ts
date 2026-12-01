import { lstat, readdir, unlink } from 'node:fs/promises'
import path from 'node:path'
import { usage_state_path } from '#scripts/usage/usage-state-path'
import { run_board_sound_name } from './run-board-sound-name'

// The sound cache pruned of the files no board has used for a while. The cache directory is shared by
// every repository and kit version on the machine, so a file is judged by its age alone, never by
// whether this kit still names it: a reused file has its modification time moved to the moment of use
// (`run-board-sound-wav.ts` → `used`), so a file untouched for `MAX_AGE_DAYS` is one nothing played.
// Only regular files directly in the directory whose names have the cache's own shape are deleted.
//
// A live board starts it once and lets it go (`run-board-cli.ts`): every step is an asynchronous call
// run off the thread, so the frames draw between them, and one start looks at no more than `MAX_FILES`
// files.

const { MAX_AGE_DAYS, is_cache_file } = run_board_sound_name
const MAX_FILES = 5000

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

// The stale cache files in `directory` deleted, each by its own asynchronous calls; how many were.
async function prune(directory = usage_state_path.sounds(), now_ms = Date.now()): Promise<number> {
	const files = await cache_files(directory)
	const removed = await Promise.all(files.map(async (file) => await pruned(file, now_ms)))

	return removed.filter(Boolean).length
}

// The pruning started and let go: it never holds or fails the board.
function start(directory?: string): void {
	void prune(directory)
}

const run_board_sound_prune = { MAX_AGE_DAYS, MAX_FILES, prune, start }

export { run_board_sound_prune }
