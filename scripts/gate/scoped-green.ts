import { file_map_stamp, type FileMapStampAccess } from '#scripts/josh/file-map-stamp'
import { hook_decision } from '#scripts/josh/hook-decision'
import { run_record_path } from '#scripts/josh/run-record-path'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { review_stamps } from '#scripts/review/review-stamps'
import { test_unit_guard } from '#scripts/test/test-unit-guard'
import { gate_tree, type GateTree } from './gate-tree'

// Whether the two scoped checks have been green on *this exact tree* by the time the review is
// briefed.
//
// **It fixes when `lint:related` and `test:related` run.** A gate and a review round started on a
// tree neither check has read return their findings one round trip at a time; one call running both
// checks first returns most of them at once.
//
// **It fixes when the checks run, and only one writer decides whether.** Nothing here skips a check or
// reinterprets its output, and `josh gate` still runs its four checks exactly as before. The one other
// reader is the checks' own re-run, which narrows to what moved since this record (`since-green.ts`).
// The one writer without a run behind it is `josh ship`'s scoped pair after a merge with the default
// branch that shares nothing with the branch (`run-ship-synced-scope.ts`, joshuafolkken/kit#4985).
//
// **The judgement is the gate's own, not a second one.** "There is a record and nothing it covers has
// moved" is `file_map_stamp.changed_since` plus the base equality `gate_skip.reusable_green_gate`
// already compares and the inputs fingerprint each record carries (`verification-inputs.ts`), over the
// same `FileMapStamp` shape written to the same kind of file. A second definition of "this tree is
// unchanged" is the clone `CLAUDE.md` prohibits, and it is exactly where two commands would start
// disagreeing about one working tree. The one deliberate difference: this reader ignores josh's own
// `.josh/` run records, while the gate's own reuse (`gate_skip` via `review_brief.matching_stamp`)
// does not — safe, because the gate still lints and tests those records.
//
// **It refuses `josh review:brief`, and now the local `josh gate` too, but never CI's**.
// The brief was the first refusal point because it is where `review:attest`
// mints the nonce a round is counted against, so no countable review round bypasses it. But the gate
// itself runs *before* the brief, and a run that reached it on a tree the scoped pair had never read
// paid for the gap anyway — so `verification-gate.ts` reads this same record one step earlier and
// refuses to start. The one gate that must never be refused is CI's: `.github/workflows/ci.yml` runs
// `pnpm josh gate --verbose --no-unit`, with no scoped check in front of it, so the gate's pre-check
// fires only when the unit suite is included — which excludes `--no-unit` — and never under `--force`.

// The escape hatch, on by default like every other distributed guard: a convention nobody can turn
// off is one a person cannot get past on the day the record is wrong about their tree.
const SWITCH_ENV_KEY = 'JOSH_SCOPED_GREEN'

const SUCCESS_EXIT_CODE = 0

const LINT_SCRIPT = 'lint:related'
const TEST_SCRIPT = 'test:related'
const LINT_COMMAND = `pnpm josh ${LINT_SCRIPT}`
const TEST_COMMAND = `pnpm josh ${TEST_SCRIPT}`
const CHECK_RELATED_COMMAND = 'pnpm josh check:related'

interface ScopedCheck {
	script: string
	command: string
	stamp: FileMapStampAccess
	// Present and `undefined` rather than optional: under `exactOptionalPropertyTypes` an absent
	// property and one holding `undefined` are different types, and the value here comes from an
	// optional field of `ScopedSources`.
	source: string | undefined
}

// The record paths, overridable so a test can plant one without overwriting the record a real run in
// this checkout relies on — the same reason `gate_skip.reusable_green_gate` takes a `source`.
// `is_unit_skipped` is overridable for the same reason, so a suite running in a checkout with vitest
// can stand in for a project without one. `is_lane_child` is the gate's answer for a dispatched lane
// child, absent for every other caller.
interface ScopedSources {
	lint?: string
	test?: string
	is_unit_skipped?: boolean
	is_lane_child?: boolean
	// Defaults to whether this checkout is the running lane child's own (`lane-child-marker.ts`).
	is_lane?: boolean
}

// **`test:related` is required only where it can ever answer**. In a project
// whose unit guard skips — vitest absent with no project test script to run in its place, or a basic
// project with no test file — `test:related` runs
// nothing and so writes no record, and requiring one refused the gate forever with no way through.
// The guard's own decision is asked rather than re-derived, so the writer and this reader agree; a
// project with a unit suite still needs the record, and a run that executed nothing still writes none.
function checks_of(sources: ScopedSources): ReadonlyArray<ScopedCheck> {
	const lint = {
		script: LINT_SCRIPT,
		command: LINT_COMMAND,
		stamp: review_stamps.lint_related_stamp,
		source: sources.lint,
	}
	const test = {
		script: TEST_SCRIPT,
		command: TEST_COMMAND,
		stamp: review_stamps.test_related_stamp,
		source: sources.test,
	}

	return (sources.is_unit_skipped ?? test_unit_guard.is_skipping(process.cwd()))
		? [lint]
		: [lint, test]
}

// **A record josh itself keeps under `.josh/` does not unseat a green record** (joshuafolkken/kit#4905):
// `metrics --accept` and the ship's own approval re-record write there after the pair passed, and the
// preflight re-ran both checks over nothing but that bookkeeping. The gate still lints and tests the
// whole change, and a later scoped run reads such a file as moved since its record.

// **An unreadable record reads as an absent one, and that is the safe direction.** `read` swallows a
// malformed or foreign file and answers `undefined`, so the two cases are indistinguishable here —
// and the consequence of treating one as the other is a single scoped run, against the
// alternative of briefing a review on a tree nothing has checked.
function describes_tree(
	check: ScopedCheck,
	tree: Record<string, string>,
	base: string,
	is_overlooked: (relative: string) => boolean = run_record_path.is_run_record,
): boolean {
	const stamp = check.stamp.read(check.source)

	return (
		stamp !== undefined &&
		file_map_stamp.changed_since(stamp, tree).every((relative) => is_overlooked(relative)) &&
		file_map_stamp.describes_base(stamp, base) &&
		check.stamp.describes_inputs(stamp)
	)
}

// **Whether there is a tree to speak about at all**, asked once and used from both ends: the reader
// refuses nothing when it is false, and the writer records nothing. Two copies of it would be two
// answers to one question — the reader could then refuse over a tree the writer had declined to
// vouch for, which is a wedge with no way out.
//
// An empty file map is a tree with nothing for a scoped check to read, and a base that could not be
// resolved is git failing to answer rather than evidence about the tree.
function is_describable(files: Record<string, string>, base: string | undefined): base is string {
	return base !== undefined && Object.keys(files).length > 0
}

// **The switch is the third state that must never refuse**, and it is a person's decision rather than
// a reading — so it sits on the reader alone. A run with the guard turned off still records, which is
// what lets turning it back on take effect immediately.
function is_answerable(tree: Record<string, string>, base: string | undefined): base is string {
	if (!hook_decision.is_switch_enabled(SWITCH_ENV_KEY)) return false

	return is_describable(tree, base)
}

function stale_checks(
	tree: Record<string, string>,
	base: string | undefined,
	sources: ScopedSources,
): ReadonlyArray<ScopedCheck> {
	if (!is_answerable(tree, base)) return []

	return checks_of(sources).filter((check) => !describes_tree(check, tree, base))
}

function missing_checks(
	tree: Record<string, string>,
	base: string | undefined,
	sources: ScopedSources = {},
): ReadonlyArray<string> {
	return stale_checks(tree, base, sources).map((check) => check.command)
}

// The same answer as `missing_checks`, as the `josh` script names a caller runs rather than the
// command lines a refusal prints — so the ship supervisor meets the
// precondition itself by running exactly what the refusal would have asked for.
function missing_scripts(
	tree: Record<string, string>,
	base: string | undefined,
	sources: ScopedSources = {},
): ReadonlyArray<string> {
	return stale_checks(tree, base, sources).map((check) => check.script)
}

// The scripts whose green record still describes this tree, which `check:related` need not run again
// (joshuafolkken/kit#5156). A tree with no answer reuses nothing, never reading silence as green. A
// moved `.josh/` record counts here: the gate is not behind `check:related` to lint and test it.
function overlooks_nothing(): boolean {
	return false
}

function green_scripts(
	tree: Record<string, string>,
	base: string | undefined,
	sources: ScopedSources = {},
): ReadonlyArray<string> {
	if (!is_answerable(tree, base)) return []

	return checks_of(sources)
		.filter((check) => describes_tree(check, tree, base, overlooks_nothing))
		.map((check) => check.script)
}

const REFUSAL_HEADLINE = '⛔ scoped checks not green on this tree'

// **The way out travels with the refusal.** A message saying only "not verified" leaves the caller
// holding the same question and no sanctioned answer, which is how the checks ended up after the
// review in the first place. So the text names the one command that closes it, what it costs, and
// the expected next move: reissuing this call, or for a lane child's gate, handing over to ship.
const REISSUE_STEP = 'and reissue this command.'

// joshuafolkken/kit#4776: a lane child that reissued the gate here ran it in the foreground for three
// minutes before `ship`, which runs its own gate beside the review, so that green was never used.
const LANE_CHILD_STEP =
	'then hand over to `pnpm josh ship --detach --review "<title> #<N>"` rather than reissuing the ' +
	'gate — this is a dispatched lane child, and ship runs the gate beside the review ' +
	'(`.claude/skills/workflow-commands/chain-rule.md` step 0).'

// **Only the gate's pre-check sets `is_lane_child`**: a lane child refused at `josh run:review` reissues
// it as chain-rule step 0 says, so `review:brief`'s callers keep the reissue wording.
function next_step_of(sources: ScopedSources): string {
	return sources.is_lane_child === true ? LANE_CHILD_STEP : REISSUE_STEP
}

// joshuafolkken/kit#7593: a lane's own bare `test:related` runs the touched scope and records no
// full-reach green, so a lane closes the refusal with `check:related`, whose nested call is full reach.
function closing_command(sources: ScopedSources): string {
	const is_lane = sources.is_lane ?? lane_child_marker.is_child_of(process.cwd())

	return is_lane
		? `\`${CHECK_RELATED_COMMAND}\`, which runs both at full reach`
		: `\`${LINT_COMMAND} && ${TEST_COMMAND}\`, measured at 13.8 seconds`
}

function refusal(missing: ReadonlyArray<string>, sources: ScopedSources): string {
	return (
		`${REFUSAL_HEADLINE}: ${missing.join(' and ')} ` +
		'have not passed on the files this branch changed. The gate and review round 1 start together, ' +
		'so a brief composed now describes a tree neither check has read — joshuafolkken/kit#1503 spent ' +
		'282 seconds, 31% of the run, picking up one lint rule and one failing test at a time after its ' +
		'review had already started. Run them in one call — ' +
		`${closing_command(sources)} — ${next_step_of(sources)} ` +
		'The record fixes when the checks run: only a merge with the default branch sharing nothing ' +
		"with this branch's change is recorded without a run. " +
		'`.claude/skills/workflow-commands/chain-rule.md` → "Orchestration facts single-sourced here".'
	)
}

function refusal_for(
	tree: Record<string, string>,
	base: string | undefined,
	sources: ScopedSources = {},
): string | undefined {
	const missing = missing_checks(tree, base, sources)

	return missing.length === 0 ? undefined : refusal(missing, sources)
}

// **A record is written only by a bare invocation, and any argument at all withholds it.** A path
// narrows which files were read; a flag can narrow just as hard behind a spelling that looks like
// every other flag — `--shard`, `--project`, `--testNamePattern` and `--exclude` all exit 0 having
// run a fraction of the suite. Telling a narrowing flag from a reporter flag would be a judgement
// maintained per runner, and getting it wrong writes a full green record for a partial run. Requiring
// a bare invocation costs at most one extra scoped run and cannot fail in the unsafe direction.
function is_recordable_scope(command_arguments: ReadonlyArray<string>): boolean {
	return command_arguments.length === 0
}

// Read *before* the checks start, so what they were green on can be compared with what the tree looked
// like when they finished — and read at all only when a record could follow it.
async function read_before(
	command_arguments: ReadonlyArray<string>,
): Promise<GateTree | undefined> {
	if (!is_recordable_scope(command_arguments)) return undefined

	return await gate_tree.read_gate_tree()
}

// **A tree that moved while the checks were in flight is not the tree they read** — an editor save,
// or the `PostToolUse` formatter rewriting a file mid-run. This is the comparison `record_green_gate`
// makes for the gate's own record, asked here for the same reason: without it a record vouches for
// bytes no check ever saw, it does so silently, and it does so in the unsafe direction.
function is_unmoved(before: GateTree, after: GateTree): boolean {
	if (before.base !== after.base) return false

	return JSON.stringify(before.files) === JSON.stringify(after.files)
}

interface GreenOptions {
	target?: string | undefined
	blobs?: Record<string, string> | undefined
	deferred?: number | undefined
}

function record_green(
	stamp: FileMapStampAccess,
	tree: GateTree,
	{ target, blobs, deferred }: GreenOptions = {},
): void {
	if (!is_describable(tree.files, tree.base)) return

	try {
		stamp.write(tree.files, { target, base: tree.base, blobs, deferred })
	} catch {
		/* a record that could not be written re-runs the checks rather than skipping them */
	}
}

// `before` is `undefined` both when the arguments ruled a record out and when the caller decided the
// run was inconclusive — a vitest the guard skipped rather than ran, say. Either way there is nothing
// to vouch for, and the two do not need telling apart here.
interface GreenRecord {
	blobs?: Record<string, string>
	before: GateTree | undefined
	exit_code: number
	// Where the record lands, defaulted by the stamp itself. It exists for the same reason
	// `record_green` and `gate_skip.reusable_green_gate` take one: without it this function can only
	// write the real per-checkout record, so a suite exercising it would vouch for the surrounding
	// run's own tree — the second-writer trap the gate and round-1 records close the same way.
	target?: string
	// The related test files the cap left to CI (`test-related-deferred.ts`, joshuafolkken/kit#10077).
	deferred?: number
}

async function record_if_green(stamp: FileMapStampAccess, record: GreenRecord): Promise<void> {
	const { before, exit_code, target } = record

	if (
		before === undefined ||
		exit_code !== SUCCESS_EXIT_CODE ||
		!is_unmoved(before, await gate_tree.read_gate_tree())
	) {
		return
	}

	record_green(stamp, before, { target, blobs: record.blobs, deferred: record.deferred })
}

const scoped_green = {
	LINT_COMMAND,
	LINT_SCRIPT,
	REFUSAL_HEADLINE,
	SWITCH_ENV_KEY,
	TEST_COMMAND,
	TEST_SCRIPT,
	green_scripts,
	is_recordable_scope,
	is_unmoved,
	missing_checks,
	missing_scripts,
	read_before,
	record_green,
	record_if_green,
	refusal_for,
}

export type { GreenRecord, ScopedSources }
export { scoped_green }
