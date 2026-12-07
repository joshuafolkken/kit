import { check_related_reuse } from '#scripts/gate/check-related-reuse'
import { check_reuse, type CheckRecords } from '#scripts/gate/check-reuse'
import { gate_labels } from '#scripts/gate/gate-labels'
import type { GateTree } from '#scripts/gate/gate-tree'
import type { BufferedProcessResult } from '#scripts/lib/buffered-process'

// **The gate's eslint, reused while none of its inputs moved** (joshuafolkken/kit#9492). Before eslint
// runs inside `lint --changed`, the `eslint` record answers whether a green it took still holds — the
// paths eslint itself lints, its configuration, its tools (`verification-inputs.ts`). A whole run and
// the narrowed `lint --changed` run record their green — the narrowed run reads every changed input, and
// an unchanged one keeps the green it had; a shard's run read half of them, so it reuses but never
// records.
//
// `reusing_stage` is the same reuse for any `lint:related` stage with a declared label — the structural
// guard tests and the unused members scan (`lint-related-reuse.ts`, joshuafolkken/kit#9499).

interface EslintReuse {
	record: boolean
}

interface StageReuse extends EslintReuse {
	label: string
	command: string
}

interface ReuseStore {
	records: CheckRecords
	read_tree: () => Promise<GateTree>
}

const DEFAULT_STORE: ReuseStore = {
	records: check_reuse.DEFAULT_RECORDS,
	read_tree: check_related_reuse.read_tree,
}

const ESLINT_COMMAND = 'eslint'

// No skip marker and no warning word: the gate's `lint` step stays a quiet pass (`gate-report.ts`).
function reused_result(label: string, at: string): BufferedProcessResult {
	return {
		output: `${label}: reused — green at ${at} and none of its inputs moved since`,
		exit_code: 0,
		elapsed_ms: 0,
	}
}

async function record(
	result: BufferedProcessResult,
	stage: StageReuse,
	tree: GateTree,
	records: CheckRecords,
): Promise<void> {
	const { exit_code, output, elapsed_ms } = result
	const step = { label: stage.label, command: stage.command, exit_code, output }

	await check_reuse.record_green_checks([{ ...step, elapsed_ms }], tree, records)
}

// The tree is read before the run, so a file edited while the stage ran leaves the green unrecorded.
async function reusing_stage<T extends BufferedProcessResult>(
	run: () => Promise<T>,
	stage: StageReuse,
	store: ReuseStore = DEFAULT_STORE,
): Promise<T | BufferedProcessResult> {
	const tree = await store.read_tree()
	const reusable = await check_reuse.reusable_checks([stage.label], tree, store.records)
	const at = reusable.get(stage.label)

	if (at !== undefined) return reused_result(stage.label, at)

	const result = await run()

	if (stage.record) await record(result, stage, tree, store.records)

	return result
}

async function reusing<T extends BufferedProcessResult>(
	run: () => Promise<T>,
	reuse: EslintReuse,
	store: ReuseStore = DEFAULT_STORE,
): Promise<T | BufferedProcessResult> {
	const stage = { ...reuse, label: gate_labels.ESLINT_LABEL, command: ESLINT_COMMAND }

	return await reusing_stage(run, stage, store)
}

const eslint_reuse = {
	reusing,
	reusing_stage,
}

export { eslint_reuse }
export type { EslintReuse, ReuseStore, StageReuse }
