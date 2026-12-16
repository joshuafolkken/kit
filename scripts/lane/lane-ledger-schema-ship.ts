import { z } from 'zod'
import { lane_ledger_kind } from './lane-ledger-kind'

// The lane ledger lines `josh ship` writes about itself — a stop, the preflight's `unplanned` notice
// and the inner steps of a stage — and each `josh run:chain` ahead of it, joined into the entry union by `lane-ledger-schema.ts`.

const { KIND } = lane_ledger_kind

// Every early-push decision, including a skip before a push process could start. `head` is the commit
// it decided on and `slots` how many review slots the round opened (joshuafolkken/kit#7503), absent
// where unknown and on a line recorded before it had them.
const early_push_schema = z.object({
	kind: z.literal(KIND.EARLY_PUSH),
	at: z.string(),
	issue: z.number().optional(),
	source: z.enum(['review', 'ship']),
	result: z.string(),
	head: z.string().optional(),
	slots: z.number().optional(),
})

// A `josh ship` that stopped on `issue`: `reason` is the stage it stopped at, or `conflict` — the
// retrospective's stop reason — and `cause` why (`run-ship-stop-cause.ts`), absent on a stop recorded
// before it had one. `preconditions` names the kinds a preflight stop found unmet (`run-ship-preflight.ts`),
// with `pre-detach` where a lane child's fast checks went red (joshuafolkken/kit#4478) and `unpinned`
// where its `test:pinned` did (joshuafolkken/kit#5228), beside them or alone, absent on any other
// stop and on one recorded before it had them. `findings` names the `<category>:<severity>` of each
// finding that decided a review or round-2 stop — the blocking ones, else the fixed ones
// (joshuafolkken/kit#4426), absent where none decided the stop. `base` is the change base a review
// failure or a followup `check` stopped on, so its re-ship can tell a fix-only tree from a moved base
// (joshuafolkken/kit#6141, joshuafolkken/kit#6675), absent on every other stop. `checks` names the CI
// checks a followup `check` stop's wait reported failed (joshuafolkken/kit#7333), absent on every other
// stop and on one recorded before it had them. `unpinned` is the path an `unpinned` stop took and the
// unpinned places it found (joshuafolkken/kit#7552): `no-reason` with no recorded `--unpinned-ok` reason,
// `new-site` with one the places outran, `truncated` with one a check cut at its first unpinned hunk
// never applies (`run-review-pinned-accepted.ts`), absent on any other stop and on one recorded before
// it had it. On a cut check `hunks` is a lower bound and `remaining` counts the hunks it never probed,
// absent on an uncut one. How long it stayed stopped is derived
// from the next ship stage, not recorded, so a resumed ship never has to know the stop it ends.
// `UNPINNED` is that precondition's name, written by the pre-detach checks and read by `lane:stats`.
const UNPINNED = 'unpinned'
const UNPINNED_PATHS = ['no-reason', 'new-site', 'truncated'] as const
const unpinned_stop_schema = z.object({
	path: z.enum(UNPINNED_PATHS),
	hunks: z.number(),
	remaining: z.number().optional(),
})
const stop_schema = z.object({
	kind: z.literal(KIND.STOP),
	at: z.string(),
	issue: z.number(),
	reason: z.string(),
	cause: z.string().optional(),
	preconditions: z.array(z.string()).optional(),
	findings: z.array(z.string()).optional(),
	base: z.string().optional(),
	checks: z.array(z.string()).optional(),
	unpinned: unpinned_stop_schema.optional(),
})
// One `josh run:chain` on `issue`, done or stopped: `at` is its end and `elapsed_ms` its length, so the
// next run's start ends the wait after a stop. `stage` names where it stopped and `reason` why — the
// stage exited non-zero (`exit`) or exited 0 on a notice that holds the run (`hold`) — both absent on a
// run that finished. `join` marks the half after the review (joshuafolkken/kit#7024). `stages` is each
// stage that ran, the stopped one included, with its start and length; absent on a line written before
// it was recorded (joshuafolkken/kit#7736). `exit_code` is the stopped stage's exit code (0 on a hold) and
// `refusal` the kind of a procedural stop the run named (`metrics-growth`, `scoped-not-green`), which
// tells those reruns from a real failure on the line (joshuafolkken/kit#7926); both absent on a
// finished run and on a line written before they were recorded. `cause` is the stop's reason as one
// identifier of `CHAIN_STOP_CAUSES` — never the stage's output — named from the fields above
// (`lane-chain-stop-cause.ts`); absent on a finished run and on a line written before it was recorded
// (joshuafolkken/kit#9492).
const CHAIN_REFUSALS = ['metrics-growth', 'scoped-not-green'] as const
const CHAIN_STOP_CAUSES = [
	...CHAIN_REFUSALS,
	'held',
	'review-moved',
	'review-unpinned',
	'review-handover',
	'failed',
	'exit-other',
] as const
const chain_stage_schema = z.object({
	name: z.string(),
	at: z.string(),
	elapsed_ms: z.number(),
})
const chain_stop_reason_schema = z.enum(['exit', 'hold'])
// One stop of a run whose concurrent group stopped at more than one stage: the same fields the line
// carries for its first stop.
const chain_stop_schema = z.object({
	stage: z.string(),
	reason: chain_stop_reason_schema,
	exit_code: z.number(),
	refusal: z.enum(CHAIN_REFUSALS).optional(),
	cause: z.enum(CHAIN_STOP_CAUSES),
})
// `stops` is every stop of the stopped group in stage order, its first the one `stage` names; absent on
// a finished run and on a line written before it was recorded.
const chain_schema = z.object({
	kind: z.literal(KIND.CHAIN),
	at: z.string(),
	issue: z.number(),
	elapsed_ms: z.number(),
	join: z.boolean(),
	stage: z.string().optional(),
	reason: chain_stop_reason_schema.optional(),
	exit_code: z.number().optional(),
	refusal: z.enum(CHAIN_REFUSALS).optional(),
	cause: z.enum(CHAIN_STOP_CAUSES).optional(),
	stops: z.array(chain_stop_schema).optional(),
	stages: z.array(chain_stage_schema).optional(),
})
// One `josh run:chain` stage on `issue`, appended as it ends so a run killed or stopped part way still
// leaves the stages it finished (joshuafolkken/kit#8286): `at` is the stage's end, as on a `stage` line,
// so its start is `at` less `elapsed_ms`, and `result` is `stopped` on the stage the run stopped at
// (non-zero exit or a hold), and `pending` on a stage whose wait was cut at the chunk below the
// prompt-cache TTL with its work still running, which is no stop (joshuafolkken/kit#8705).
const chain_stage_entry_schema = chain_stage_schema.extend({
	kind: z.literal(KIND.CHAIN_STAGE),
	issue: z.number(),
	result: z.enum(['passed', 'stopped', 'pending']),
})
// The ship's `unplanned` answer `josh check:related` printed to the lane of `issue` ahead of the ship,
// so a preflight `unplanned` stop after it is told apart in `lane:stats` (joshuafolkken/kit#5203).
const unplanned_notice_schema = z.object({
	kind: z.literal(KIND.UNPLANNED_NOTICE),
	at: z.string(),
	issue: z.number(),
	files: z.array(z.string()),
})
// One evaluation of `josh ship`'s preflight on `issue`, passed or stopped (`run-ship-preflight.ts`):
// `evaluated` names the precondition kinds it asked and `unmet` the ones it found unmet, empty on a
// pass, so each kind's stops are read against its evaluations (joshuafolkken/kit#7874). A reused
// verdict asked nothing and writes none; a stop's `preconditions` stays as it was.
const preflight_schema = z.object({
	kind: z.literal(KIND.PREFLIGHT),
	at: z.string(),
	issue: z.number(),
	evaluated: z.array(z.string()),
	unmet: z.array(z.string()),
})
// One inner step of a `josh ship` stage on `issue` — the overlap wait inside `sync`, the scoped pair
// inside `gate` — so `lane:breakdown` names what a stage spent its time on (joshuafolkken/kit#5294).
// `at` is its end and `elapsed_ms` its length, as on a stage row. `fallback` names why a scoped pair's
// check read the whole branch change (`since-green.ts`, joshuafolkken/kit#5531). `runs` counts the times
// this ship process ran the scoped pair's checks, this one included, and `rerun` names why a run after
// the first ran again (`run-ship-pair-runs.ts`, joshuafolkken/kit#5538) — both absent on a lap that ran none.
// On a `josh gate` lap `rerun` names why the gate ran and `reused_tree` the tree hash of a gate the ship
// reused rather than started (`run-ship-gate-runs.ts`, joshuafolkken/kit#5567). On a scoped pair lap
// `named` counts the files the pair was narrowed to, and `unsplit` is the reason the import graph could
// not split a merge (`test-related-synced.ts`), both absent where neither happened — read by
// `lane:stats --pairs` (joshuafolkken/kit#6189), written by the ship (joshuafolkken/kit#6196).
// `breakdown` counts what each condition added to a pair named after a merge, before duplicates are
// dropped (`run-ship-synced-scope.ts`, joshuafolkken/kit#7788), and on every named pair the files each
// check was handed and the unchecked own edits a merge's names took in (joshuafolkken/kit#7846) —
// absent on a pair that named nothing.
const scope_breakdown_schema = z
	.object({
		both: z.number(),
		unsplit: z.number(),
		read_by_tests: z.number(),
		shared: z.number(),
		lint_meeting: z.number(),
		own_edits: z.number(),
		lint_named: z.number(),
		test_named: z.number(),
	})
	.partial()

// `resumed_from` says whether a scoped pair lap started from the tree a stopped round 2 read
// (`round-2-fix`) or not (`none`) — `run-ship-narrowed.ts` (joshuafolkken/kit#7789). `queued_ms` is the
// wait a scoped pair spent behind another pair of the same ship before its lap started, absent when
// none was ahead (`run-ship-pair-runs.ts`, joshuafolkken/kit#8864).
const ship_lap_schema = z.object({
	kind: z.literal(KIND.SHIP_LAP),
	at: z.string(),
	issue: z.number(),
	stage: z.string(),
	step: z.string(),
	elapsed_ms: z.number(),
	fallback: z.string().optional(),
	runs: z.number().optional(),
	rerun: z.string().optional(),
	queued_ms: z.number().optional(),
	reused_tree: z.string().optional(),
	is_reused: z.boolean().optional(),
	named: z.number().optional(),
	unsplit: z.string().optional(),
	breakdown: scope_breakdown_schema.optional(),
	resumed_from: z.enum(['round-2-fix', 'none']).optional(),
})

// A merging `josh followup`'s size of `issue`: the Issue's declared size estimate and the branch's
// measured diff, test files included (joshuafolkken/kit#8589), so `lane:stats` reads how far estimates miss the guide's
// counting (joshuafolkken/kit#5384). Written before the merge, while the branch is still checked out.
// `missed` marks a diff past the split cap (the notice bar before joshuafolkken/kit#7579): a size the pre-dispatch assessment let through, as
// the started lane is never split (joshuafolkken/kit#7183). `adopted` marks a theme lane whose body
// carries an adopt-branch row: its size says nothing of its time, so `lane-pace.ts` leaves it unjudged
// (joshuafolkken/kit#9164); absent on any other lane and on a line recorded before it had one.
const counts_schema = z.object({ files: z.number(), lines: z.number() })
const size_schema = z.object({
	kind: z.literal(KIND.SIZE),
	at: z.string(),
	issue: z.number(),
	declared: counts_schema,
	actual: counts_schema,
	missed: z.boolean().optional(),
	adopted: z.boolean().optional(),
})

type ChainEntry = z.infer<typeof chain_schema>
type ChainRecord = Omit<ChainEntry, 'kind' | 'at'>
type ChainStageEntry = z.infer<typeof chain_stage_schema>
type ChainStageLedgerRecord = Omit<z.infer<typeof chain_stage_entry_schema>, 'kind'>
type ChainStageResult = ChainStageLedgerRecord['result']
type ChainRefusal = NonNullable<ChainEntry['refusal']>
type ChainStopCause = NonNullable<ChainEntry['cause']>
type PreflightEntry = z.infer<typeof preflight_schema>
type PreflightLedgerRecord = Omit<PreflightEntry, 'kind' | 'at'>
type UnpinnedStop = z.infer<typeof unpinned_stop_schema>
type UnpinnedPath = UnpinnedStop['path']

const lane_ledger_schema_ship = {
	UNPINNED,
	chain_schema,
	chain_stage_entry_schema,
	early_push_schema,
	preflight_schema,
	ship_lap_schema,
	size_schema,
	stop_schema,
	unplanned_notice_schema,
}

export type {
	ChainEntry,
	ChainRecord,
	ChainRefusal,
	ChainStageEntry,
	ChainStopCause,
	ChainStageLedgerRecord,
	ChainStageResult,
	PreflightEntry,
	PreflightLedgerRecord,
	UnpinnedPath,
	UnpinnedStop,
}
export { lane_ledger_schema_ship }
