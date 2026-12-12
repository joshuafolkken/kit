import path from 'node:path'
import { unused_members_check } from '#scripts/exports/unused-members-check'
import type { CheckRecords } from '#scripts/gate/check-reuse'
import type { GateTree } from '#scripts/gate/gate-tree'
import { structural_checks } from '#scripts/gate/structural-checks'
import type { ChangedFileScope } from '#scripts/git/changed-file-scope'
import { git_spawn } from '#scripts/git/git-spawn'
import { review_tree } from '#scripts/review/review-tree'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReuseStore } from './eslint-reuse'
import { lint_related_reuse } from './lint-related-reuse'

// joshuafolkken/kit#9499: the structural and unused members stages ran on every `lint:related`, inputs
// unchanged or not. They now reuse their green while no source moved — and a moved source runs them again.

const make_directory = temporary_directory('suite')
const SOURCE = 'scripts/a.ts'
const DOCUMENT = 'docs/a.md'
const ROOT = '/repo'
const RECORDED: GateTree = { files: { [SOURCE]: 'source-1', [DOCUMENT]: 'doc-1' }, base: 'base-a' }
const DOCUMENT_MOVED: GateTree = { ...RECORDED, files: { ...RECORDED.files, [DOCUMENT]: 'doc-2' } }
const SOURCE_MOVED: GateTree = { ...RECORDED, files: { ...RECORDED.files, [SOURCE]: 'source-2' } }
const ALL: ChangedFileScope = { mode: 'all', files: [], reason: 'whole tree' }
const GREEN = { exit_code: 0, output: '' }

function records_in(prefix: string): CheckRecords {
	const directory = make_directory(`lint-related-reuse-${prefix}`)

	return function record_of(label: string): string {
		return path.join(directory, `${label}.json`)
	}
}

function store_on(records: CheckRecords, tree: GateTree): ReuseStore {
	return { records, read_tree: async () => tree }
}

beforeEach(() => {
	vi.spyOn(git_spawn, 'read').mockResolvedValue('')
	vi.spyOn(review_tree, 'read_changed_tree').mockResolvedValue(RECORDED.files)
	vi.spyOn(structural_checks, 'is_due').mockReturnValue(true)
})

afterEach(() => {
	vi.restoreAllMocks()
})

// How many times the structural checks ran over a first run on `RECORDED` and a second on `moved`.
async function structural_runs(moved: GateTree, exit_code = 0): Promise<number> {
	const run = vi.spyOn(structural_checks, 'run_structural').mockResolvedValue(exit_code)
	const records = records_in('structural-')

	await lint_related_reuse.structural(ALL, ROOT, store_on(records, RECORDED))
	await lint_related_reuse.structural(ALL, ROOT, store_on(records, moved))

	return run.mock.calls.length
}

function spawn_green(): ReturnType<typeof vi.spyOn> {
	return vi.spyOn(unused_members_check, 'spawn_unused_members').mockResolvedValue(GREEN)
}

describe('lint_related_reuse.structural', () => {
	it('reuses its green when only a file outside its inputs moved', async () => {
		await expect(structural_runs(DOCUMENT_MOVED)).resolves.toBe(1)
	})

	it('runs again when a source input moved', async () => {
		await expect(structural_runs(SOURCE_MOVED)).resolves.toBe(2)
	})

	it('records no green for a failed run', async () => {
		await expect(structural_runs(RECORDED, 1)).resolves.toBe(2)
	})

	it('runs nothing and records nothing when not due', async () => {
		vi.spyOn(structural_checks, 'is_due').mockReturnValue(false)
		const run = vi.spyOn(structural_checks, 'run_structural')
		const store = store_on(records_in('idle-'), RECORDED)

		await expect(lint_related_reuse.structural(ALL, ROOT, store)).resolves.toBe(0)
		expect(run).not.toHaveBeenCalled()
	})
})

describe('lint_related_reuse.unused_members', () => {
	it('reuses a whole scan green when only a file outside its inputs moved', async () => {
		const run = spawn_green()
		const records = records_in('unused-')

		await lint_related_reuse.unused_members(ROOT, undefined, store_on(records, RECORDED))
		const reused = await lint_related_reuse.unused_members(
			ROOT,
			[SOURCE],
			store_on(records, DOCUMENT_MOVED),
		)

		expect(run).toHaveBeenCalledTimes(1)
		// The reused line names this stage, not eslint.
		expect(reused.output).toMatch(/^unused-members: reused/u)
	})

	it('scans again when a source input moved', async () => {
		const run = spawn_green()
		const records = records_in('unused-moved-')

		await lint_related_reuse.unused_members(ROOT, undefined, store_on(records, RECORDED))
		await lint_related_reuse.unused_members(ROOT, undefined, store_on(records, SOURCE_MOVED))

		expect(run).toHaveBeenCalledTimes(2)
	})

	it('never records a narrowed scan as the whole program green', async () => {
		const run = spawn_green()
		const records = records_in('unused-narrowed-')

		await lint_related_reuse.unused_members(ROOT, [SOURCE], store_on(records, RECORDED))
		await lint_related_reuse.unused_members(ROOT, undefined, store_on(records, RECORDED))

		expect(run).toHaveBeenCalledTimes(2)
	})
})
