import { run_board_sound_name } from './run-board-sound-name'

// The size budget a sound cache keeps to, shared by the terminal's files (`run-board-sound-prune.ts`)
// and the browser's store (`run-board-web-sound-store.ts`): it imports nothing of Node, so the browser's
// bundle takes it as it is.

const { IN_USE_MS } = run_board_sound_name
// The most a cache keeps, in bytes: room for several builds' sounds, every theme shown, and far under
// any browser's quota for one origin (measured and reasoned in joshuafolkken/kit#9407).
const MAX_BYTES = 256_000_000

// A kept sound: its name or path, its size and its last use.
interface Kept {
	name: string
	bytes: number
	used_ms: number
}

// The names of `kept` past `max_bytes` once the most recently used are counted first: each build names
// every sound anew and its board prepares every theme (`run-board-sound-prepare-thread.ts`), so an age
// alone lets builds pile up. A sound used within `IN_USE_MS` is never one of them: every running board,
// whichever build it is on, touches each sound it plays at least that often and trusts one it touched
// for that long unasked (`run-board-sound-store.ts` → `is_kept`), so no board loses a sound in the
// middle of its use, and two boards on different builds never delete each other's — the cache runs
// over its budget by what the last day used instead.
function over_budget(kept: ReadonlyArray<Kept>, now_ms: number, max_bytes: number): Array<string> {
	const newest = kept.toSorted((left, right) => right.used_ms - left.used_ms)
	let total = 0

	return newest
		.filter((entry) => {
			total += entry.bytes

			return total > max_bytes && entry.used_ms < now_ms - IN_USE_MS
		})
		.map((entry) => entry.name)
}

const run_board_sound_budget = { MAX_BYTES, over_budget }

export type { Kept }
export { run_board_sound_budget }
