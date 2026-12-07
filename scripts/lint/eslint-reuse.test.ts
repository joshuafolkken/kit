import path from 'node:path'
import { check_related_reuse } from '#scripts/gate/check-related-reuse'
import type { GateTree } from '#scripts/gate/gate-tree'
import type { BufferedProcessResult } from '#scripts/lib/buffered-process'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { eslint_reuse, type ReuseStore } from './eslint-reuse'

// joshuafolkken/kit#9492: the gate's eslint is reused while none of its inputs moved, and only a run
// that covered every input records its green.

const make_directory = temporary_directory()
const UNREAD_TREE: GateTree = { files: {}, base: undefined }
const GREEN: BufferedProcessResult = { output: '', exit_code: 0, elapsed_ms: 1 }

function store_in(directory: string): ReuseStore {
	return {
		records: (label) => path.join(directory, `${label}.json`),
		read_tree: async () => UNREAD_TREE,
	}
}

// The live tree, so a recorded green would be reused: only the guard under test keeps it unrecorded.
function live(store: ReuseStore): ReuseStore {
	return { ...store, read_tree: check_related_reuse.read_tree }
}

describe('eslint_reuse.reusing', () => {
	let store: ReuseStore = store_in('')

	beforeEach(() => {
		store = store_in(make_directory('eslint-reuse-'))
	})

	it('runs eslint when no green is recorded', async () => {
		const run = vi.fn(async () => GREEN)

		await expect(eslint_reuse.reusing(run, { record: false }, store)).resolves.toBe(GREEN)
		expect(run).toHaveBeenCalledTimes(1)
	})

	it('records nothing from a run that read only part of the inputs', async () => {
		const run = vi.fn(async () => GREEN)

		await eslint_reuse.reusing(run, { record: false }, live(store))
		await eslint_reuse.reusing(run, { record: false }, live(store))

		expect(run).toHaveBeenCalledTimes(2)
	})

	it('reuses a recorded green while the tree stays put', async () => {
		const live_store = live(store)
		const run = vi.fn(async () => GREEN)

		await eslint_reuse.reusing(run, { record: true }, live_store)
		const reused = await eslint_reuse.reusing(run, { record: true }, live_store)

		expect(run).toHaveBeenCalledTimes(1)
		expect(reused.output).toMatch(/^eslint: reused — green at /u)
	})

	it('records nothing from a red run', async () => {
		const run = vi.fn(async () => ({ ...GREEN, exit_code: 1 }))

		await eslint_reuse.reusing(run, { record: true }, live(store))
		await eslint_reuse.reusing(run, { record: true }, live(store))

		expect(run).toHaveBeenCalledTimes(2)
	})
})
