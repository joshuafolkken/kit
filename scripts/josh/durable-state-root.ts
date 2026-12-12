import path from 'node:path'
import { PLATFORM_TEMP_ROOT, platform_temporary } from '#scripts/josh/platform-temporary'

// **Where the durable records live and what they are called, with nothing that asks git** — the part of
// `durable-state.ts` a reader that may not spawn `git rev-parse` or import its modules shares: the
// vitest config counts the open lanes from their lane-state records at load (`unit-run-marker.ts`,
// joshuafolkken/kit#6916). The common git directory is the caller's to supply.

// josh's own per-clone state inside the common git directory, in one entry of it so nothing josh writes
// sits at its root beside git's own files.
const STATE_DIRECTORY = 'josh'
const RUN_STATE_DIRECTORY = 'run-state'
const OVERRIDE_STATE_DIRECTORY = 'josh-state'

// **The common git directory is asked only when no override stands**: asking it is a `git rev-parse`
// of the checkout, and under the unit suite's override every record lookup paid that probe for an
// answer it then discarded — what timed a suite out under gate load (joshuafolkken/kit#6177).
function state_root(override: string | undefined, read_common: () => string | undefined): string {
	if (override !== undefined && override !== '') {
		return path.join(override, OVERRIDE_STATE_DIRECTORY)
	}

	const common = read_common()

	if (common === undefined) return PLATFORM_TEMP_ROOT

	return path.join(common, STATE_DIRECTORY, RUN_STATE_DIRECTORY)
}

// Read once at import, as `PLATFORM_TEMP_ROOT` is, so both roots answer for the same override.
const STATE_ROOT_OVERRIDE = process.env[platform_temporary.TEMP_ROOT_KEY]

// Every record kept here, by the prefix of its file name — the list the one-time copy from `/tmp`
// walks, so a record added here is carried over with the rest.
const PREFIX = {
	CARRY: 'josh-run-carry-',
	ENDED: 'josh-run-ended-',
	EVENTS: 'josh-run-events-',
	LANE_STATE: 'josh-lane-state-',
	LANE_ENDED: 'josh-lane-ended-',
	LANE_LEDGER: 'josh-lane-ledger-',
	WAKE_LOG: 'josh-run-wake-log-',
	BACKLOGRUN_LAUNCH: 'josh-backlogrun-launch-',
	BACKLOGRUN_LOG: 'josh-backlogrun-log-',
	HANDOFF_LOG: 'josh-run-handoff-log-',
	HANDOFF_LEDGER: 'josh-run-handoff-ledger-',
	HANDOFF_CHILD: 'josh-run-handoff-child-',
	SHIP_LOG: 'josh-ship-log-',
	SHIP_RESULT: 'josh-ship-result-',
	LANE_DISPATCH: 'josh-lane-dispatch-',
	LANE_PLAN: 'josh-lane-plan-',
	INVESTIGATION: 'josh-investigation-record-',
	GH_USAGE: 'josh-gh-usage-',
	UNIT_RUNS: 'josh-unit-runs-',
	REVIEW_RECORD: 'josh-review-record-',
} as const

// **How each record stays bounded** — one entry per prefix, so a record added above without one does not
// compile and fails `durable-state-root.test.ts` (joshuafolkken/kit#9375). `age`: removed once unwritten
// past a retention (`durable-state-prune.ts`; the lane ledger by `run:tidy`'s rotation and archive trim);
// `size`: cut in place past a limit (`durable-state-cap.ts`); `count`: its writer keeps the last N
// entries; `owner`: removed by the command that ends it; `single`: one per repository, overwritten.
// A `count` or `owner` entry names the test that pins its writer or owner in `durable-state-root.test.ts`
// (joshuafolkken/kit#9388); a store outside this directory is declared in `OUTSIDE_STORE` below.
type Bound = 'age' | 'count' | 'owner' | 'single' | 'size'

const BOUND: Readonly<Record<keyof typeof PREFIX, Bound>> = {
	CARRY: 'owner',
	ENDED: 'single',
	EVENTS: 'count',
	LANE_STATE: 'age',
	LANE_ENDED: 'age',
	LANE_LEDGER: 'age',
	WAKE_LOG: 'size',
	BACKLOGRUN_LAUNCH: 'owner',
	BACKLOGRUN_LOG: 'age',
	HANDOFF_LOG: 'age',
	HANDOFF_LEDGER: 'size',
	HANDOFF_CHILD: 'age',
	SHIP_LOG: 'age',
	SHIP_RESULT: 'age',
	LANE_DISPATCH: 'age',
	LANE_PLAN: 'age',
	INVESTIGATION: 'age',
	GH_USAGE: 'count',
	UNIT_RUNS: 'count',
	REVIEW_RECORD: 'age',
}

interface BoundedStore {
	readonly path: string
	readonly bound: Bound
	readonly source: string
}

interface UnboundedStore {
	readonly path: string
	readonly bound: 'none'
	readonly owner_issue: number
}

type OutsideStore = BoundedStore | UnboundedStore

// **How each store outside this directory stays bounded** (joshuafolkken/kit#9388) — what `BOUND`, keyed
// by record prefix, has no row for. A bounded store names the module that bounds it; an unbounded one
// the open Issue that owns its bound. A store with neither is not listed: it is reported instead.
const COMPILE_CACHE_SOURCE = 'tools/josh/josh-compile-cache.ts'
const OUTSIDE_STORE: ReadonlyArray<OutsideStore> = [
	// Two weeks unwritten, `bash-revert/` 30 days, `scratch/` cut at a size.
	{ path: '.josh/tmp/', bound: 'age', source: 'scripts/josh/temporary-prune.ts' },
	// 30 days unused, then the least recently used past a size (`run-board-sound-budget.ts`).
	{
		path: '~/.claude/josh/sounds',
		bound: 'size',
		source: 'scripts/run/board/sound/run-board-sound-prune.ts',
	},
	// A served board's sounds in its browser's IndexedDB, by the same two rules.
	{
		path: 'IndexedDB josh-run-board-sounds',
		bound: 'size',
		source: 'scripts/run/board/web/run-board-web-sound-store.ts',
	},
	// Each launch removes every other build's directory.
	{
		path: 'node_modules/.cache/kit-josh-compile',
		bound: 'single',
		source: COMPILE_CACHE_SOURCE,
	},
	// Each hook launch removes every other build's directory.
	{
		path: 'node_modules/.cache/kit-hook-compile',
		bound: 'single',
		source: COMPILE_CACHE_SOURCE,
	},
]

const durable_state_root = {
	BOUND,
	OUTSIDE_STORE,
	PREFIX,
	STATE_DIRECTORY,
	STATE_ROOT_OVERRIDE,
	state_root,
}

export type { OutsideStore }
export { durable_state_root }
