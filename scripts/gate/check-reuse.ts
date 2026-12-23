import { git_command } from '#scripts/git/git-command'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import {
	file_map_stamp,
	type FileMapStamp,
	type FileMapStampAccess,
} from '#scripts/josh/file-map-stamp'
import { stamp_file } from '#scripts/josh/stamp-file'
import { review_stamps } from '#scripts/review/review-stamps'
import { review_tree } from '#scripts/review/review-tree'
import { test_related_deferred } from '#scripts/test/test-related-deferred'
import { check_inputs } from './check-inputs'
import { gate_labels } from './gate-labels'
import { gate_report, type GateStepResult } from './gate-report'
import type { GateTree } from './gate-tree'
import { moved_paths } from './moved-paths'
import { verification_inputs, type PrettierIgnored } from './verification-inputs'

// One green record per declared check, so a gate re-run starts only the checks whose inputs moved
// (`verification-inputs.ts` declares what each of kit's checks reads; a project's own gate steps
// declare theirs with `paths`, `project-step-reuse.ts`). The whole-gate record (`gate-skip.ts`) is
// refused the moment the merge base moves; a main sync that brought in only `.claude/**/*.md` then
// re-ran lint and the type check over sources neither had a reason to read again. What moved since a
// record is `moved-paths.ts`.
//
// **A record is reuse of a result, not a check dropped**: no base, an empty changed-file map, an
// unreadable base diff, no root or a fingerprint of the check's tools and environment that moved
// answers "not reusable", and an undeclared check is never reusable. The records are written and read
// only where the CLI entry resolved their destination (`CheckRecords`), so a suite driving the gate
// never plants a green record over the live tree.

const CHECK_PREFIX = 'josh-gate-check-'

interface InputContext {
	is_ignored: PrettierIgnored
	root: string
}

// What one check reads: the fingerprint its record is taken under, and whether a moved path is one of
// its inputs. A label with no inputs declared answers `undefined`, and is never reused or recorded.
interface CheckInputs {
	fingerprint: () => string
	touches: (moved: ReadonlyArray<string>, context: InputContext) => Promise<boolean>
}

type InputsOf = (label: string) => CheckInputs | undefined

function declared_inputs(label: string): CheckInputs | undefined {
	if (!verification_inputs.is_declared(label)) return undefined

	return {
		fingerprint: () => verification_inputs.fingerprint([label]),
		touches: async (moved, context) =>
			await check_inputs.touches_inputs(label, moved, context.is_ignored, context.root),
	}
}

function check_stamp(inputs: CheckInputs): FileMapStampAccess {
	return file_map_stamp.create(CHECK_PREFIX, PROJECT_ROOT, inputs.fingerprint)
}

// Where each check's record lives — a parameter so a test plants records in a directory of its own.
type CheckRecords = (label: string) => string

function default_records(label: string): string {
	return stamp_file.stamp_path(`${CHECK_PREFIX}${label}-`, PROJECT_ROOT)
}

interface ReuseContext extends InputContext {
	tree: GateTree
	records: CheckRecords
}

async function is_stamp_reusable(
	inputs: CheckInputs,
	stamp: FileMapStamp,
	context: ReuseContext,
): Promise<boolean> {
	const moved = await moved_paths.moved_since(stamp, context.tree)

	if (moved === undefined || !check_stamp(inputs).describes_inputs(stamp)) return false

	return !(await inputs.touches(moved, context))
}

// The time the check's record was taken, or `undefined` when the check has to run.
async function reused_at(
	label: string,
	inputs: CheckInputs | undefined,
	context: ReuseContext,
): Promise<string | undefined> {
	if (inputs === undefined) return undefined

	const stamp = check_stamp(inputs).read(context.records(label))

	if (stamp === undefined) return undefined

	return (await is_stamp_reusable(inputs, stamp, context)) ? stamp.taken_at : undefined
}

async function read_root(): Promise<string | undefined> {
	try {
		return await git_command.repository_root()
	} catch {
		return undefined
	}
}

// Each reusable check's label, mapped to when it was last green.
async function reusable_checks(
	labels: ReadonlyArray<string>,
	tree: GateTree,
	records: CheckRecords = default_records,
	inputs_of: InputsOf = declared_inputs,
): Promise<ReadonlyMap<string, string>> {
	const root = await read_root()

	if (root === undefined) return new Map()

	const context = { tree, records, root, is_ignored: check_inputs.prettier_ignored(root) }
	const answers = await Promise.all(
		labels.map(
			async (label) => [label, await reused_at(label, inputs_of(label), context)] as const,
		),
	)

	return new Map(answers.flatMap(([label, at]) => (at === undefined ? [] : [[label, at] as const])))
}

// Only a silently passed check is recorded.
function is_quiet_pass(result: GateStepResult): boolean {
	return !gate_report.is_gate_step_failed(result) && gate_report.has_nothing_to_say(result)
}

interface RecordTarget {
	tree: GateTree
	records: CheckRecords
	inputs_of: InputsOf
}

// `deferred` is the count of related test files the unit step left to CI, so a later reuse of this
// record still prints it (`test-related-deferred.ts`, joshuafolkken/kit#10077).
function write_label(label: string, target: RecordTarget, deferred?: number): void {
	const inputs = target.inputs_of(label)

	if (inputs === undefined) return
	const { tree } = target

	check_stamp(inputs).write(tree.files, {
		target: target.records(label),
		base: tree.base,
		deferred,
	})
}

// A carried verdict has no unit output to read the deferred count from, so it takes the count of the
// `test:related` green record of this very tree — none when that record describes another tree.
function carried_deferred(label: string, tree: GateTree): number | undefined {
	if (label !== gate_labels.UNIT_LABEL) return undefined
	const stamp = review_stamps.test_related_stamp.read()

	if (stamp === undefined) return undefined

	return file_map_stamp.changed_since(stamp, tree.files).length === 0 ? stamp.deferred : undefined
}

// Records these labels as green on this tree. A caller without gate results of its own must have
// verified the tree first (`wip-verdict-carry.ts`, `shared-gate-record.ts`).
function write_green_labels(
	labels: ReadonlyArray<string>,
	tree: GateTree,
	records: CheckRecords = default_records,
	inputs_of: InputsOf = declared_inputs,
): void {
	for (const label of labels) {
		write_label(label, { tree, records, inputs_of }, carried_deferred(label, tree))
	}
}

// The deferred count a check's record carries — `undefined` when none was deferred or no record exists.
function recorded_deferred(
	label: string,
	records: CheckRecords = default_records,
	inputs_of: InputsOf = declared_inputs,
): number | undefined {
	const inputs = inputs_of(label)

	return inputs === undefined ? undefined : check_stamp(inputs).read(records(label))?.deferred
}

// The labels of the checks that passed silently — the ones a green record may answer for.
function quiet_labels(results: ReadonlyArray<GateStepResult>): Array<string> {
	return results.filter((result) => is_quiet_pass(result)).map((result) => result.label)
}

// A run step states its deferred count in its output, a reused one in the note it carried forward.
function deferred_of(result: GateStepResult): number | undefined {
	return test_related_deferred.count_of(result.deferred_note ?? result.output)
}

function write_records(results: ReadonlyArray<GateStepResult>, target: RecordTarget): void {
	for (const result of results) {
		if (is_quiet_pass(result)) write_label(result.label, target, deferred_of(result))
	}
}

// Every scoped check that passed silently, recorded against the tree it read — a red gate's green
// checks included, since each record answers for its own check alone. Nothing is written when the tree
// moved while the checks ran, and a failed write leaves no record, the safe direction either way.
async function record_green_checks(
	results: ReadonlyArray<GateStepResult>,
	tree: GateTree,
	records: CheckRecords = default_records,
	inputs_of: InputsOf = declared_inputs,
): Promise<void> {
	try {
		const after = await review_tree.read_changed_tree()

		if (JSON.stringify(after) !== JSON.stringify(tree.files)) return

		write_records(results, { tree: { files: after, base: tree.base }, records, inputs_of })
	} catch {
		/* no record is the safe answer */
	}
}

const check_reuse = {
	DEFAULT_RECORDS: default_records,
	quiet_labels,
	record_green_checks,
	recorded_deferred,
	reusable_checks,
	write_green_labels,
}

export type { CheckInputs, CheckRecords, InputsOf }
export { check_reuse }
