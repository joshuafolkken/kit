import { check_reuse } from '#scripts/gate/check-reuse'
import { gate_labels } from '#scripts/gate/gate-labels'
import type { GateTree } from '#scripts/gate/gate-tree'
import type { BufferedProcessResult } from '#scripts/lib/buffered-process'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { eslint_reuse, type ReuseStore } from './eslint-reuse'

// joshuafolkken/kit#9492: the gate's eslint is reused while none of its inputs moved, and only a run
// that covered every input records its green. Whether a record still holds, and which results are
// recorded, is `check-reuse.ts`'s answer (`check-reuse.test.ts`); it is stubbed here, so the suite does
// not depend on the checkout's git state (a shallow CI clone has no merge base, and no record holds).

const TREE: GateTree = { files: { 'a.ts': 'x' }, base: 'base' }
const GREEN: BufferedProcessResult = { output: '', exit_code: 0, elapsed_ms: 1 }
const GREEN_AT = '2026-12-07T00:00:00.000Z'

const STORE: ReuseStore = {
	records: (label) => label,
	read_tree: async () => TREE,
}

function stub_records(recorded: ReadonlyMap<string, string>): ReturnType<typeof vi.spyOn> {
	vi.spyOn(check_reuse, 'reusable_checks').mockResolvedValue(recorded)

	return vi.spyOn(check_reuse, 'record_green_checks').mockResolvedValue()
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('eslint_reuse.reusing without a record', () => {
	it('runs eslint when no green is recorded', async () => {
		stub_records(new Map())
		const run = vi.fn(async () => GREEN)

		await expect(eslint_reuse.reusing(run, STORE)).resolves.toBe(GREEN)
		expect(run).toHaveBeenCalledTimes(1)
	})

	it('records the run against the tree read before it', async () => {
		const record = stub_records(new Map())

		await eslint_reuse.reusing(
			vi.fn(async () => GREEN),
			STORE,
		)

		expect(record).toHaveBeenCalledWith(
			[expect.objectContaining({ label: gate_labels.ESLINT_LABEL, exit_code: 0 })],
			TREE,
			STORE.records,
		)
	})
})

describe('eslint_reuse.reusing_stage', () => {
	it('records nothing from a stage that read only part of the inputs', async () => {
		const record = stub_records(new Map())
		const stage = { label: gate_labels.EXPORTS_LABEL, command: 'exports:unused', record: false }

		await eslint_reuse.reusing_stage(
			vi.fn(async () => GREEN),
			stage,
			STORE,
		)

		expect(record).not.toHaveBeenCalled()
	})
})

describe('eslint_reuse.reusing with a record', () => {
	it('reuses a recorded green without running eslint', async () => {
		const record = stub_records(new Map([[gate_labels.ESLINT_LABEL, GREEN_AT]]))
		const run = vi.fn(async () => GREEN)

		const reused = await eslint_reuse.reusing(run, STORE)

		expect(run).not.toHaveBeenCalled()
		expect(record).not.toHaveBeenCalled()
		expect(reused.output).toBe(
			`${gate_labels.ESLINT_LABEL}: reused — green at ${GREEN_AT} and none of its inputs moved since`,
		)
	})
})
