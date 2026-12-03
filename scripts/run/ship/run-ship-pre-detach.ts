import { existsSync } from 'node:fs'
import path from 'node:path'
import { derive_check } from '#scripts/document/derive-check'
import { check_reuse, type CheckRecords } from '#scripts/gate/check-reuse'
import { gate_labels } from '#scripts/gate/gate-labels'
import type { GateStepResult } from '#scripts/gate/gate-report'
import { gate_tree } from '#scripts/gate/gate-tree'
import { metrics_totals } from '#scripts/gate/metrics-totals'
import { project_checks } from '#scripts/gate/project-checks'
import { structural_checks } from '#scripts/gate/structural-checks'
import { type_check_step } from '#scripts/gate/type-check-step'
import type { JoshResult } from '#scripts/josh/josh-run'
import { lane_ledger_schema_ship, type UnpinnedStop } from '#scripts/lane/lane-ledger-schema-ship'
import { lane_ledger_write } from '#scripts/lane/lane-ledger-write'
import { buffered_process, type BufferedProcessResult } from '#scripts/lib/buffered-process'

// The fast checks a detached `josh ship` runs in the agent's own turn, after the preflight (whatever it
// answered) and before the hand-off: a type error in a file the related-only checks never touched, an export nothing reads,
// an unknown word, or a guard test (a SKILL.md pointer, a byte budget, the command list, a source with
// no colocated test, a bare issue citation) that only the full suite runs, would otherwise first
// surface after the detach and cost a relaunched session. They answer in seconds, so the same session
// fixes what they find and ships again. A `--review` ship adds `test:pinned`, which probes the hunks
// its verdict cache does not hold (`run-ship-pre-detach-pinned.ts`).
//
// **Nothing moves out of the gate, and the gate reuses what these already answered**: a check that is
// the gate's own check passed silently here is recorded with the gate's per-check record
// (`check-reuse.ts`), so the supervised gate stage reuses it while its declared inputs have not moved
// and runs it again when they have. The record, its judgment and its inputs are the gate's; only the
// type check (`check`), `exports:unused` (`exports`) and `cspell:dot` (`cspell`) carry a gate label.
// `cspell:dot` declares every file as its input (`verification-inputs.ts`, joshuafolkken/kit#5156), so
// the gate reuses it only while no file moved. The guard tests are a slice of the unit suite and do not
// answer for the gate's `test:unit`: they are recorded under a label of their own (`guard-tests`) that
// only `run:chain`'s stage reads (`run-chain-reuse.ts`). The metrics totals stay unrecorded: they leave
// out the durations the gate's `metrics` holds.
//
// joshuafolkken/kit#3924: nine of ten ship gate stops were `exports:unused`, `cspell:dot` or a
// repository-wide guard test failing on the child's own code — none a check `test:related` selects,
// since a guard test imports no changed file.
//
// The test targets are where such failures land. A consumer has none of them, so only the ones
// present run, and a consumer meets the static checks alone.
//
// In kit the metrics ratchet's totals join them: a feature grows a total almost every time, and here
// the session that grew the total writes the reason itself rather than a relaunched one —
// `josh lint:related` has already reported the growth in the loop and `josh run:review`'s open has
// stopped on it (`metrics-totals.ts`), so this is the backstop for a growth neither settled. A total
// the branch's approval already names is re-recorded at its growth here rather than stopped
// (`--rerecord`, joshuafolkken/kit#4716). The durations are left out: they read the gate ledger,
// stale before the detach, so they stay with the supervised gate.

interface PreDetachCheck {
	list: ReadonlyArray<string>
	// The gate check this one answers for, absent where it answers for none.
	label?: string | undefined
}

interface PreDetachRun {
	check: PreDetachCheck
	result: BufferedProcessResult
	elapsed_ms: number
}

const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const SECTION_SEPARATOR = '\n\n'
const PASSED = 'pre-detach checks passed'
const { UNPINNED } = lane_ledger_schema_ship
const { METRICS_RERECORD_COMMAND } = metrics_totals
const STATIC_CHECKS: ReadonlyArray<PreDetachCheck> = [
	{ list: ['josh', 'exports:unused'], label: gate_labels.EXPORTS_LABEL },
	{ list: ['josh', gate_labels.SPELL_CHECK_TARGET], label: gate_labels.SPELL_CHECK_LABEL },
]
const GUARD_TEST_TARGETS: ReadonlyArray<string> = [
	'scripts/document',
	'scripts/claude',
	'scripts/rules',
	'scripts/josh/josh-command-map.test.ts',
	...structural_checks.STRUCTURAL_GUARD_TARGETS,
	'tools/test/pure-files.test.ts',
]
const { GUARD_TEST_COMMAND, failure_prefix, failure_section } = structural_checks

function present_targets(directory: string): ReadonlyArray<string> {
	return GUARD_TEST_TARGETS.filter((target) => existsSync(path.join(directory, target)))
}

function guard_tests(directory: string): Array<PreDetachCheck> {
	const targets = present_targets(directory)

	if (targets.length === 0) return []

	return [{ list: [...GUARD_TEST_COMMAND, ...targets], label: gate_labels.GUARD_TESTS_LABEL }]
}

// The guard tests' `josh` arguments, for `run:chain`'s stage before the review; empty when none is
// present (joshuafolkken/kit#7773).
function guard_test_argv(directory: string): ReadonlyArray<string> {
	const [check] = guard_tests(directory)

	return check === undefined ? [] : check.list.slice(1)
}

// `exports:unused`'s `josh` arguments, the static check `check:related` does not run.
function exports_argv(): ReadonlyArray<string> {
	const [exports_check] = STATIC_CHECKS

	return exports_check === undefined ? [] : exports_check.list.slice(1)
}

// The totals' judgment `josh run:review`'s open stops on (`metrics_totals.totals_check`), run again
// here as the backstop; none outside kit.
async function metrics_runs(directory: string): Promise<Array<PreDetachRun>> {
	const started = performance.now()
	const result = await metrics_totals.totals_check(directory)

	if (result === undefined) return []

	return [
		{ check: { list: METRICS_RERECORD_COMMAND }, result, elapsed_ms: performance.now() - started },
	]
}

// The generated-page check `run:chain` runs before the review, run again here; none outside kit
// (joshuafolkken/kit#7728).
function generated_page_checks(directory: string): Array<PreDetachCheck> {
	if (!project_checks.is_kit_repository(directory)) return []

	return [{ list: ['josh', ...derive_check.DERIVE_CHECK_ARGV] }]
}

async function command_lists(directory: string): Promise<Array<PreDetachCheck>> {
	const type_check = await type_check_step.resolve_type_check_args(directory)

	return [
		{ list: type_check, label: gate_labels.TYPE_CHECK_LABEL },
		...STATIC_CHECKS,
		...generated_page_checks(directory),
		...guard_tests(directory),
	]
}

async function run_in(directory: string, check: PreDetachCheck): Promise<PreDetachRun> {
	const started = performance.now()
	const result = await buffered_process.run_buffered_process(check.list, { cwd: directory })

	return { check, result, elapsed_ms: performance.now() - started }
}

interface GateRun extends PreDetachRun {
	check: { list: ReadonlyArray<string>; label: string }
}

function is_gate_run(run: PreDetachRun): run is GateRun {
	return run.check.label !== undefined
}

function gate_results(runs: ReadonlyArray<PreDetachRun>): Array<GateStepResult> {
	return runs
		.filter((run) => is_gate_run(run))
		.map(({ check, result, elapsed_ms }) => {
			return { ...result, label: check.label, command: check.list.join(' '), elapsed_ms }
		})
}

function verdict(runs: ReadonlyArray<PreDetachRun>): JoshResult {
	const failed = runs.filter(({ result }) => buffered_process.is_process_failed(result))

	if (failed.length === 0) return { code: SUCCESS_EXIT_CODE, out: PASSED }

	return {
		code: FAILURE_EXIT_CODE,
		out: failed
			.map(({ check, result }) => failure_section(check.list, result))
			.join(SECTION_SEPARATOR),
	}
}

// The `test:pinned` check a `--review` ship adds (`run-ship-pre-detach-pinned.ts`); none is asked by default.
// A red one carries the path its stop took (joshuafolkken/kit#7552).
interface PinnedResult extends JoshResult {
	unpinned?: UnpinnedStop
}

type PinnedCheck = () => Promise<PinnedResult>

async function not_asked(): Promise<JoshResult> {
	return { code: SUCCESS_EXIT_CODE, out: PASSED }
}

// The checks' answer, with the kinds a `stop` record names its red by: `pre-detach` for the static
// checks, `unpinned` for `test:pinned`, so `lane:stats` tells an unpinned stop apart
// (joshuafolkken/kit#5228), and the path that `unpinned` stop took.
interface PreDetachResult extends PinnedResult {
	preconditions?: ReadonlyArray<string>
}

function joined(result: JoshResult, pinned: JoshResult): JoshResult {
	if (pinned.code === SUCCESS_EXIT_CODE) return result
	if (result.code === SUCCESS_EXIT_CODE) return pinned

	return { code: FAILURE_EXIT_CODE, out: [result.out, pinned.out].join(SECTION_SEPARATOR) }
}

function red_kinds(result: JoshResult, pinned: JoshResult): ReadonlyArray<string> {
	return [
		...(result.code === SUCCESS_EXIT_CODE ? [] : [lane_ledger_write.PRE_DETACH_STAGE]),
		...(pinned.code === SUCCESS_EXIT_CODE ? [] : [UNPINNED]),
	]
}

// The pinned check's stop joins the others' rather than hiding them.
function with_pinned(result: JoshResult, pinned: PinnedResult): PreDetachResult {
	const preconditions = red_kinds(result, pinned)
	const { code, out } = joined(result, pinned)
	const { unpinned } = pinned

	if (preconditions.length === 0) return { code, out }

	return { code, out, preconditions, ...(unpinned !== undefined && { unpinned }) }
}

// All run at once, buffered, and every failure is reported, so one ship shows all there is to fix.
// The tree is read before they start, so a record is written only for the tree they read. **The
// metrics totals run first, alone**: they may re-record the branch's approval file
// (`metrics-command.ts`), and a file written under the others would move the tree and leave the gate
// nothing to reuse (joshuafolkken/kit#4716).
async function checks(
	directory: string = process.cwd(),
	records: CheckRecords = check_reuse.DEFAULT_RECORDS,
	pinned: PinnedCheck = not_asked,
): Promise<PreDetachResult> {
	const metrics = await metrics_runs(directory)
	const [lists, tree] = await Promise.all([command_lists(directory), gate_tree.read_gate_tree()])
	const [runs, pinned_result] = await Promise.all([
		Promise.all(lists.map(async (check) => await run_in(directory, check))),
		pinned(),
	])

	await check_reuse.record_green_checks(gate_results(runs), tree, records)

	return with_pinned(verdict([...runs, ...metrics]), pinned_result)
}

const run_ship_pre_detach = {
	GUARD_TEST_TARGETS,
	METRICS_RERECORD_COMMAND,
	PASSED,
	STATIC_CHECKS,
	UNPINNED,
	checks,
	exports_argv,
	failure_prefix,
	guard_test_argv,
	with_pinned,
}

export type { PinnedCheck, PinnedResult, PreDetachCheck, PreDetachResult }
export { run_ship_pre_detach }
