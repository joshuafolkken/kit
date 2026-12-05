import { closeSync, existsSync, openSync, readFileSync, readSync, utimesSync } from 'node:fs'
import path from 'node:path'
import { atomic_write } from '#scripts/lib/atomic-write'
import { usage_state_path } from '#scripts/usage/usage-state-path'
import { run_board_sound_name } from './run-board-sound-name'
import { run_board_sound_sources } from './run-board-sound-sources'

// Where a terminal board keeps its rendered sounds: WAV files in the josh state directory, shared by
// every repository and kit version on the machine. The cache above it (`run-board-sound-wav.ts`) is
// the same on a terminal and in a browser; only this store differs — a browser's keeps them in
// IndexedDB (`run-board-web-sound-store.ts`, stood in by `scripts/build/build-board-web.ts`). Every
// call is synchronous; a failing one throws, and the cache falls back to no file.

// A day, far inside the age a file is pruned at (`run-board-sound-name.ts` → `is_stale`), and the time
// within which a file used is kept by the size cap (`run-board-sound-prune.ts`).
const CHECK_MS = run_board_sound_name.IN_USE_MS
// When this process last wrote, used or found each file.
const checked_ms = new Map<string, number>()

// A sound's file within `scope` (a directory), as the OS player opens it.
function handle_of(scope: string, file: string): string {
	return path.join(scope, file)
}

function has(handle: string): boolean {
	return existsSync(handle)
}

// A file reused: its modification time moved to now, so the pruning that deletes files no board has
// used for a while keeps it (`run-board-sound-prune.ts`); a file that cannot be touched is used as it
// is — it is only pruned sooner, then rendered again.
function used(handle: string): void {
	const now = new Date()

	checked_ms.set(handle, now.getTime())

	try {
		utimesSync(handle, now, now)
	} catch {
		// see above
	}
}

function write(handle: string, wav: Uint8Array): void {
	atomic_write.replace_file(handle, wav)
	checked_ms.set(handle, Date.now())
}

// Whether a file resolved earlier is still there, its use recorded: a board that runs for days asks as
// it plays, so another board's pruning keeps the files it plays, and one deleted meanwhile is rendered
// again. Frames ask it, so the file itself is asked at most once every `CHECK_MS`.
function is_kept(handle: string): boolean {
	if (Date.now() - (checked_ms.get(handle) ?? 0) < CHECK_MS) return true
	if (!has(handle)) return false
	used(handle)

	return true
}

// The first `bytes` of the file; throws when it cannot be read.
function head_of(handle: string, bytes: number): Uint8Array {
	const head = new Uint8Array(bytes)
	const descriptor = openSync(handle, 'r')

	try {
		readSync(descriptor, head, 0, bytes, 0)
	} finally {
		closeSync(descriptor)
	}

	return head
}

// The whole of a stored entry; none where it cannot be read.
function bytes_of(handle: string): Uint8Array | undefined {
	try {
		return readFileSync(handle)
	} catch {
		return undefined
	}
}

const run_board_sound_store = {
	bytes_of,
	handle_of,
	has,
	head_of,
	is_kept,
	// Read as each sound resolves, as the cache always read it.
	scope: (): string => usage_state_path.sounds(),
	sources_digest: (): string => run_board_sound_sources.digest(),
	used,
	write,
}

export { run_board_sound_store }
