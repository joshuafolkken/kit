import { unused_members_check } from '#scripts/exports/unused-members-check'
import { gate_labels } from '#scripts/gate/gate-labels'
import { structural_checks } from '#scripts/gate/structural-checks'
import type { ChangedFileScope } from '#scripts/git/changed-file-scope'
import type { BufferedProcessResult } from '#scripts/lib/buffered-process'
import { eslint_reuse, type ReuseStore } from './eslint-reuse'

// **`lint:related`'s structural and unused members stages, reused while none of their inputs moved**
// (joshuafolkken/kit#9499). Each records its green under its own label (`verification-inputs.ts`).
//
// The structural guard tests read the whole program whenever they are due, so any due run records.
// A run that is not due ran nothing and returns 0 without touching the record. The unused members scan
// reads the whole program only with no file list; a narrowed scan reuses a whole green — a superset —
// but never records its own.

const STRUCTURAL_COMMAND = 'structural'
const UNUSED_MEMBERS_COMMAND = 'unused-members'

type UnusedMembersRun = Awaited<ReturnType<typeof unused_members_check.spawn_unused_members>>

async function structural(
	scope: ChangedFileScope,
	root: string,
	store?: ReuseStore,
): Promise<number> {
	if (!structural_checks.is_due(scope, root)) return 0

	const stage = { label: gate_labels.STRUCTURAL_LABEL, command: STRUCTURAL_COMMAND, record: true }
	const result = await eslint_reuse.reusing_stage(
		async (): Promise<BufferedProcessResult> => {
			const exit_code = await structural_checks.run_structural(scope, root)

			return { output: '', exit_code, elapsed_ms: 0 }
		},
		stage,
		store,
	)

	return result.exit_code ?? 1
}

async function unused_members(
	root: string,
	files: ReadonlyArray<string> | undefined,
	store?: ReuseStore,
): Promise<UnusedMembersRun> {
	const stage = {
		label: gate_labels.UNUSED_MEMBERS_LABEL,
		command: UNUSED_MEMBERS_COMMAND,
		record: files === undefined,
	}
	const result = await eslint_reuse.reusing_stage(
		async (): Promise<BufferedProcessResult> => {
			const run = await unused_members_check.spawn_unused_members(root, files)

			return { ...run, elapsed_ms: 0 }
		},
		stage,
		store,
	)

	return { output: result.output, exit_code: result.exit_code ?? 1 }
}

const lint_related_reuse = {
	structural,
	unused_members,
}

export { lint_related_reuse }
