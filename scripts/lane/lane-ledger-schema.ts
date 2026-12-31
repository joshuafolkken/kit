import { run_startup_schema } from '#scripts/run/startup/run-startup-schema'
import { z } from 'zod'
import { lane_ledger_kind } from './lane-ledger-kind'
import { lane_ledger_pinned_origin } from './lane-ledger-pinned-origin'
import { lane_ledger_schema_dispatch } from './lane-ledger-schema-dispatch'
import { lane_ledger_schema_estimate } from './lane-ledger-schema-estimate'
import { lane_ledger_schema_load } from './lane-ledger-schema-load'
import { lane_ledger_schema_offer } from './lane-ledger-schema-offer'
import { lane_ledger_schema_related } from './lane-ledger-schema-related'
import { lane_ledger_schema_round } from './lane-ledger-schema-round'
import { lane_ledger_schema_ship } from './lane-ledger-schema-ship'
import { lane_ledger_schema_split } from './lane-ledger-schema-split'

// The shape of each line `lane-ledger.ts` appends and reads back — one schema per entry kind.

const { KIND } = lane_ledger_kind
const { early_push_schema, ship_lap_schema, size_schema, stop_schema, unplanned_notice_schema } =
	lane_ledger_schema_ship
const { pinned_origin_schema } = lane_ledger_pinned_origin
const { load_schema } = lane_ledger_schema_load
const { lint_related_schema, test_related_schema } = lane_ledger_schema_related
const { round_one_schema, round_two_schema, offerable_schema, core_wait_schema } =
	lane_ledger_schema_round
const { split_notice_schema, split_filed_schema, push_miss_schema } = lane_ledger_schema_split
const { dispatch_schema } = lane_ledger_schema_dispatch

const merge_schema = z.object({ kind: z.literal(KIND.MERGE), at: z.string(), issue: z.number() })
const check_schema = z.object({
	label: z.string(),
	elapsed_ms: z.number(),
	is_passed: z.boolean(),
	is_reused: z.boolean().optional(),
	// The CPU milliseconds the check's process tree spent, so a core weight can be re-measured from
	// the ledger (joshuafolkken/kit#4362). Absent where the gate could not read it (off macOS).
	cpu_ms: z.number().optional(),
	// Why the unit leg ran the whole suite instead of the related tests — a stable kind, never the
	// file it names (joshuafolkken/kit#4397). Absent when it narrowed, and on every other check.
	fallback: z.string().optional(),
	// The unit leg's since-green no-op: nothing moved, so it ran no test (joshuafolkken/kit#4457).
	is_unmoved: z.boolean().optional(),
	// The lint check started from an empty cache, or one that lost at least half its entries, so its
	// time is the cache's and not the change's (joshuafolkken/kit#9243). Absent on a warm one.
	is_cold: z.boolean().optional(),
	// Which linter the lint check ran — absent on every other check and on rows written before it, all
	// of them ESLint's.
	linter: lint_related_schema.shape.linter,
	// The width the check asked the core budget for, the width it ran at and how long it waited, so a
	// unit claim's wait for room is read per run (joshuafolkken/kit#4451). Absent on a check that
	// claimed none — a reused one, or one inside another gate's claim.
	claim: z.object({ requested: z.number(), granted: z.number(), waited_ms: z.number() }).optional(),
})
const gate_schema = z.object({
	kind: z.literal(KIND.GATE),
	at: z.string(),
	elapsed_ms: z.number(),
	is_passed: z.boolean(),
	// The unit suite's own duration, present when this gate ran it — the one
	// record of a full vitest run `josh metrics` reads, so the suite is never timed twice.
	unit_ms: z.number().optional(),
	// The whole cores busy outside this gate, beyond the machine's baseline, at its start or its end —
	// whichever was higher. Absent when the machine could not be read.
	external_cores: z.number().optional(),
	// Each check's own duration and verdict, so `josh lane:stats` can name the check a slow gate waited
	// on. A reused check started no process: its row says so, and its zero is no timing.
	checks: z.array(check_schema).optional(),
	// A gate that reused a green record for this tree and base and started no check: counted, never
	// timed (joshuafolkken/kit#4397).
	is_reused: z.boolean().optional(),
	// Why a gate that ran its checks did not reuse the green record — `gate_skip.miss_kind`'s kind,
	// never its sentence (joshuafolkken/kit#8285). Absent on a reused gate and on older rows.
	fallback: z.string().optional(),
	// The lane the gate ran in, so `josh lane:breakdown` puts its checks under the lane's ship gate;
	// absent outside a lane and on a row written before it (joshuafolkken/kit#5319).
	issue: z.number().optional(),
})
// One finished stage of a lane's run, passed or failed: `at` is its end and `elapsed_ms` its length, so
// its start is read from the two. `issue` is absent where the writer does not hold one — `followup`'s
// CI wait where the run did not know its issue. On that `ci-wait` row,
// `check_ms` is each check seen pending and then settled, by the time it settled into the wait, and
// `last_check` the one that settled last — the wait's critical path (joshuafolkken/kit#5295).
// `has_rerun` marks a wait where a settled check was seen pending again (joshuafolkken/kit#7202).
const stage_schema = z.object({
	kind: z.literal(KIND.STAGE),
	at: z.string(),
	stage: z.string(),
	elapsed_ms: z.number(),
	issue: z.number().optional(),
	last_check: z.string().optional(),
	check_ms: z.record(z.string(), z.number()).optional(),
	has_rerun: z.literal(true).optional(),
})
// A `josh ship` on `issue` whose actual change overlapped the open pull requests of `lanes` on `paths`
// before its sync: it waited `waited_ms` for their ships to end, and `is_cleared` is false where the
// wait ran out first (joshuafolkken/kit#3901).
const overlap_schema = z.object({
	kind: z.literal(KIND.OVERLAP),
	at: z.string(),
	issue: z.number(),
	lanes: z.array(z.number()),
	paths: z.array(z.string()),
	waited_ms: z.number(),
	is_cleared: z.boolean(),
})
// A `backlog:drive` pass that left a free lane empty: `reason` is why — the offer verdict that started
// nothing, or the hand-back that stopped the driver. How long the lane stayed empty is derived from the
// next `held`, `released` or `dispatch` entry, the way a stop's wait is (joshuafolkken/kit#3995).
// `waiting` names the issues a `chain` / `gate` hold waited on (joshuafolkken/kit#4513).
const held_schema = z.object({
	kind: z.literal(KIND.HELD),
	at: z.string(),
	reason: z.string(),
	waiting: z.array(z.number()).optional(),
})
// The end of a hold no dispatch ended: every lane taken — one opened outside the driver included — or
// the run finished, so no free lane is owed a child any more.
const released_schema = z.object({ kind: z.literal(KIND.RELEASED), at: z.string() })
// A `lane:pause` (`paused`) or `lane:resume` (`running`) of `issue`'s lane, so a measurement reads the
// time its processes stood stopped (joshuafolkken/kit#5168) — the lane state file keeps only the last.
const lane_state_schema = z.object({
	kind: z.literal(KIND.LANE_STATE),
	at: z.string(),
	issue: z.number(),
	state: z.enum(['paused', 'running']),
})
// One vitest run's slowest test files, each with its wall time from environment setup to its last
// test, so a unit run whose wall time far outran its CPU names the file it stalled on
// (joshuafolkken/kit#4451). Written by the run itself (`tools/test/unit-file-reporter.ts`).
const unit_file_schema = z.object({ file: z.string(), elapsed_ms: z.number() })
const unit_files_schema = z.object({
	kind: z.literal(KIND.UNIT_FILES),
	at: z.string(),
	files: z.array(unit_file_schema),
})
// One `josh test:pinned` run that probed (joshuafolkken/kit#5078): `held` hunks the verdict cache
// answered, and each probed hunk's `file`, the test files it ran (`tests`, absent where vitest wrote no
// report) and its wall time. `issue` is the lane it ran in, absent outside a lane. `rewired` counts the
// hunks not probed as an import moved under a new name (joshuafolkken/kit#5235), and `over_cap` the
// ones whose file reaches more test files than the cap (joshuafolkken/kit#5503), absent on older rows.
// `origin` is what started the run, and `discarded` marks a `run:review` background run stopped before
// its answer, written by the stop with its wall time so far (joshuafolkken/kit#5262); both absent on
// older rows. A probe's `pinned_by` names a red the type check reached before the whole reach ran
// (joshuafolkken/kit#5385), absent on a test's verdict. `misses` counts the probed hunks by why the
// cache did not hold their verdict (joshuafolkken/kit#7806), absent on older rows. `first_unpinned`
// marks a run under `--first-unpinned`, `reasoned` one under an `--unpinned-ok` reason, `cut` counts
// the probes its stop never started, and `tree_hash` names the work tree it read
// (joshuafolkken/kit#7809); each absent where it does not apply and on older rows. Origin values live
// in the constants leaf.
const test_pinned_probe_schema = z.object({
	file: z.string(),
	tests: z.number().optional(),
	elapsed_ms: z.number(),
	pinned_by: z.literal('type-check').optional(),
})
const test_pinned_schema = z.object({
	kind: z.literal(KIND.TEST_PINNED),
	at: z.string(),
	issue: z.number().optional(),
	held: z.number(),
	rechecked: z.number().optional(),
	unregistered: z.number().optional(),
	misses: z.record(z.string(), z.number()).optional(),
	rewired: z.number().optional(),
	over_cap: z.number().optional(),
	probes: z.array(test_pinned_probe_schema),
	elapsed_ms: z.number(),
	origin: pinned_origin_schema.optional(),
	discarded: z.boolean().optional(),
	first_unpinned: z.boolean().optional(),
	reasoned: z.boolean().optional(),
	cut: z.number().optional(),
	tree_hash: z.string().optional(),
})
// The lane limit a run started under or `lane:limit` set it to (`lane-limit-history.ts`, joshuafolkken/kit#6139).
const limit_schema = z.object({ kind: z.literal(KIND.LIMIT), at: z.string(), limit: z.number() })
const entry_schema = z.discriminatedUnion('kind', [
	early_push_schema,
	run_startup_schema.entry_schema,
	merge_schema,
	gate_schema,
	load_schema,
	dispatch_schema,
	stage_schema,
	stop_schema,
	lane_ledger_schema_ship.chain_schema,
	lane_ledger_schema_ship.chain_stage_entry_schema,
	overlap_schema,
	held_schema,
	released_schema,
	round_one_schema,
	round_two_schema,
	offerable_schema,
	lane_ledger_schema_offer.offer_schema,
	core_wait_schema,
	unit_files_schema,
	test_related_schema,
	lint_related_schema,
	test_pinned_schema,
	split_notice_schema,
	split_filed_schema,
	unplanned_notice_schema,
	lane_ledger_schema_ship.preflight_schema,
	lane_state_schema,
	push_miss_schema,
	ship_lap_schema,
	size_schema,
	limit_schema,
	lane_ledger_schema_estimate.estimate_schema,
	lane_ledger_schema_estimate.declared_schema,
])

type LedgerEntry = z.infer<typeof entry_schema>
type MergeEntry = z.infer<typeof merge_schema>
type GateEntry = z.infer<typeof gate_schema>
type LoadEntry = z.infer<typeof load_schema>
type DispatchEntry = z.infer<typeof dispatch_schema>
type StageEntry = z.infer<typeof stage_schema>
type StopEntry = z.infer<typeof stop_schema>
type OverlapEntry = z.infer<typeof overlap_schema>
type HeldEntry = z.infer<typeof held_schema>
type RoundOneEntry = z.infer<typeof round_one_schema>
type RoundTwoEntry = z.infer<typeof round_two_schema>
type OfferableEntry = z.infer<typeof offerable_schema>
type CoreWaitEntry = z.infer<typeof core_wait_schema>
type CoreWaitRecord = Omit<CoreWaitEntry, 'kind' | 'at'>
type UnitFilesEntry = z.infer<typeof unit_files_schema>
type UnitFileRecord = z.infer<typeof unit_file_schema>
type TestRelatedEntry = z.infer<typeof test_related_schema>
type TestRelatedRecord = Omit<TestRelatedEntry, 'kind' | 'at'>
type LintRelatedEntry = z.infer<typeof lint_related_schema>
type LintRelatedRecord = Omit<LintRelatedEntry, 'kind' | 'at'>
type TestPinnedEntry = z.infer<typeof test_pinned_schema>
type TestPinnedRecord = Omit<TestPinnedEntry, 'kind' | 'at'>
type SplitNoticeEntry = z.infer<typeof split_notice_schema>
type SplitNoticeRecord = Omit<SplitNoticeEntry, 'kind' | 'at'>
type SplitFiledEntry = z.infer<typeof split_filed_schema>
type SplitFiledRecord = Omit<SplitFiledEntry, 'kind' | 'at'>
type UnplannedNoticeEntry = z.infer<typeof unplanned_notice_schema>
type UnplannedNoticeRecord = Omit<UnplannedNoticeEntry, 'kind' | 'at'>
type LaneStateChangeEntry = z.infer<typeof lane_state_schema>
type LaneStateChangeRecord = Omit<LaneStateChangeEntry, 'kind' | 'at'>
type PushMissEntry = z.infer<typeof push_miss_schema>
type ShipLapEntry = z.infer<typeof ship_lap_schema>
type ShipLapRecord = Omit<ShipLapEntry, 'kind' | 'at'>
type SizeEntry = z.infer<typeof size_schema>
type SizeRecord = Omit<SizeEntry, 'kind' | 'at'>
type LimitEntry = z.infer<typeof limit_schema>
type RoundOneRecord = Omit<RoundOneEntry, 'kind' | 'at'>
type RoundTwoRecord = Omit<RoundTwoEntry, 'kind' | 'at'>
// What a finished gate reports; the ledger stamps the kind and the time.
type GateRecord = Omit<GateEntry, 'kind' | 'at'>
type GateCheckRecord = z.infer<typeof check_schema>
type StageRecord = Omit<StageEntry, 'kind' | 'at'>
type StopRecord = Omit<StopEntry, 'kind' | 'at'>
type OverlapRecord = Omit<OverlapEntry, 'kind' | 'at'>
type HeldRecord = Omit<HeldEntry, 'kind' | 'at' | 'waiting'> & {
	waiting?: ReadonlyArray<number> | undefined
}

const lane_ledger_schema = { entry_schema }

export type {
	CoreWaitEntry,
	CoreWaitRecord,
	DispatchEntry,
	GateCheckRecord,
	GateEntry,
	GateRecord,
	HeldEntry,
	HeldRecord,
	LaneStateChangeEntry,
	LaneStateChangeRecord,
	LedgerEntry,
	LimitEntry,
	LintRelatedEntry,
	LintRelatedRecord,
	LoadEntry,
	MergeEntry,
	OfferableEntry,
	OverlapEntry,
	OverlapRecord,
	PushMissEntry,
	RoundOneEntry,
	RoundOneRecord,
	RoundTwoEntry,
	RoundTwoRecord,
	ShipLapEntry,
	ShipLapRecord,
	SizeEntry,
	SizeRecord,
	SplitFiledEntry,
	SplitFiledRecord,
	SplitNoticeEntry,
	SplitNoticeRecord,
	StageEntry,
	StageRecord,
	StopEntry,
	StopRecord,
	TestPinnedEntry,
	TestPinnedRecord,
	TestRelatedEntry,
	TestRelatedRecord,
	UnitFileRecord,
	UnitFilesEntry,
	UnplannedNoticeEntry,
	UnplannedNoticeRecord,
}
export { lane_ledger_schema }
