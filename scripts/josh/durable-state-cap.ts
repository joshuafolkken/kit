import {
	closeSync,
	constants,
	ftruncateSync,
	lstatSync,
	openSync,
	writeFileSync,
	writeSync,
} from 'node:fs'
import path from 'node:path'
import { repository_lock } from '#scripts/git/repository-lock'
import { stamp_file } from '#scripts/josh/stamp-file'
import { transcript_tail } from '#scripts/time-runtime/transcript-tail'

// **A log one owner appends to for ever is cut at a size, not an age** — the run's wake log
// (`run-wake.ts`) is written on every wake, so its last write never grows two weeks old and the age
// prune (`durable-state-prune.ts`) never reaches it (joshuafolkken/kit#9358). Its one reader, the
// board, reads only its end (`run-board-operation-read.ts`). The hand-off ledger (`run-handoff-brief.ts`)
// is cut the same way: its one reader wants a digest's last whole row (joshuafolkken/kit#9375).
//
// Past the limit the log is copied to one previous generation, replacing any older one, and then cut
// **in place** to its last whole lines — far more than the board's tail read — so the board reads the
// same newest operation right after the cut. In place, not by a rename: the wake's detached session
// holds the log open for its whole life with `O_APPEND` (`detached-launch.ts`), so a renamed log
// would keep every later line and the board would read a frozen one. `O_APPEND` writes land at the
// end the cut leaves; a line appended between the copy and the cut is lost, a window of microseconds.
// The previous generation keeps the log's suffix, so the age prune removes it.
// One cut at a time, under a lock no cut waits on; the size is read again under it.

const LIMIT_BYTES = 52_428_800
const KEPT_TAIL_BYTES = 1_048_576
const PREVIOUS_MARK = '-previous'
// eslint-disable-next-line no-bitwise -- POSIX open flags are a bit field, as in `detached-launch.ts`
const CUT_FLAGS = constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW
const EMPTY_BYTES = 0
const PREVIOUS_MODE = 0o600
const LOCK_SUFFIX = '.cap.lock'
const NO_WAIT_MS = 0
const NEWLINE = '\n'

// The size past which a log is cut, and how much of its end the cut keeps.
interface CapLimits {
	readonly limit_bytes: number
	readonly kept_bytes: number
}

const DEFAULT_LIMITS: CapLimits = { limit_bytes: LIMIT_BYTES, kept_bytes: KEPT_TAIL_BYTES }

function previous_of(target: string): string {
	const { dir, name, ext } = path.parse(target)

	return path.join(dir, `${name}${PREVIOUS_MARK}${ext}`)
}

function is_previous(name: string): boolean {
	return path.parse(name).name.endsWith(PREVIOUS_MARK)
}

function is_over(target: string, limit_bytes: number): boolean {
	return lstatSync(target).size > limit_bytes && stamp_file.is_own_regular_file(target)
}

// The same inode emptied and given back `tail`, so a writer holding it open keeps writing to the log.
function rewrite_in_place(target: string, tail: string): void {
	const descriptor = openSync(target, CUT_FLAGS)

	try {
		ftruncateSync(descriptor, EMPTY_BYTES)
		writeSync(descriptor, tail)
	} finally {
		closeSync(descriptor)
	}
}

// The last `kept_bytes` of the log from its first whole line; a log no longer than that is kept whole.
function kept_tail(target: string, kept_bytes: number): string {
	const tail = transcript_tail.read_tail(target, kept_bytes)

	if (lstatSync(target).size <= kept_bytes) return tail

	return tail.slice(tail.indexOf(NEWLINE) + 1)
}

function cut_held(target: string, limits: CapLimits): boolean {
	if (!is_over(target, limits.limit_bytes)) return false

	// The previous generation is the log's last `limit_bytes`, not all of it: a log that grew far past
	// the limit between two cuts is not kept whole beside the live one (joshuafolkken/kit#9494).
	writeFileSync(previous_of(target), kept_tail(target, limits.limit_bytes), { mode: PREVIOUS_MODE })
	rewrite_in_place(target, kept_tail(target, limits.kept_bytes))

	return true
}

// Whether the log was cut: false when it is under the limit, gone, not this account's, or another
// cut holds the lock.
function cap_log(target: string, limits: CapLimits = DEFAULT_LIMITS): boolean {
	try {
		if (!is_over(target, limits.limit_bytes)) return false

		const lock = `${target}${LOCK_SUFFIX}`
		const did_cut = repository_lock.with_lock_sync(() => cut_held(target, limits), lock, NO_WAIT_MS)

		return did_cut ?? false
	} catch {
		return false
	}
}

const durable_state_cap = { KEPT_TAIL_BYTES, LIMIT_BYTES, cap_log, is_previous, previous_of }

export { durable_state_cap }
