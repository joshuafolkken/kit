import { scoped_green } from '#scripts/gate/scoped-green'
import { tree_verdict, type TreeVerdict } from '#scripts/gate/tree-verdict'
import { changed_paths } from '#scripts/git/changed-paths'
import { git_command } from '#scripts/git/git-command'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lint_parallel } from './lint-parallel'
import { lint_related } from './lint-related'

vi.mock('./format-steps', () => ({ format_steps: { run_scoped: vi.fn(async () => 0) } }))

// joshuafolkken/kit#5657: a bare run on a tree it already answered for linted it again.

vi.mock('#scripts/git/git-command', () => ({ git_command: { repository_root: vi.fn() } }))
vi.mock('./lint-parallel', () => ({
	lint_parallel: {
		run_lint_checks: vi.fn(),
		run_lint_parallel_checks: vi.fn(),
		with_import_cycles: vi.fn(async (lint: Promise<number>) => await lint),
	},
}))
// Mocked so no case reads or writes this checkout's real records.
vi.mock('#scripts/gate/scoped-green', () => ({
	scoped_green: { read_before: vi.fn(), record_if_green: vi.fn() },
}))
vi.mock(import('#scripts/gate/tree-verdict'), async (import_original) => {
	const { tree_verdict: real } = await import_original()

	return { tree_verdict: { ...real, read: vi.fn(), record: vi.fn() } }
})
// A fresh run's other checks, each mocked green as `lint-related.test.ts` mocks them.
vi.mock(import('#scripts/gate/since-green'), async (import_original) => {
	const { since_green: real } = await import_original()
	const no_record = { fallback: real.FALLBACK.NO_RECORD }

	return { since_green: { ...real, read_verdict: vi.fn(async () => no_record) } }
})
vi.mock('#scripts/git/changed-paths', () => ({
	changed_paths: { read_changed_paths: vi.fn(async () => []) },
}))
vi.mock('#scripts/document/document-checks', () => ({
	document_checks: { check_all: vi.fn(() => 0), check_files: vi.fn(() => 0) },
}))
vi.mock('#scripts/exports/unused-members-check', () => ({
	unused_members_check: { spawn_unused_members: vi.fn(async () => ({ exit_code: 0, output: '' })) },
}))
// The reuse of a green stage record is `lint-related-reuse.test.ts`'s; here every stage runs.
vi.mock('./eslint-reuse', () => ({
	eslint_reuse: { reusing_stage: vi.fn(async (run: () => Promise<unknown>) => await run()) },
}))
vi.mock('#scripts/gate/structural-checks', () => ({
	structural_checks: { run_structural: vi.fn(async () => 0), is_due: vi.fn(() => true) },
}))
const SOURCE = 'scripts/a.ts'
const BEFORE_TREE = { files: { [SOURCE]: 'digest' }, base: 'a22b3479' }
const FAILED = 1
// A real file, since the narrowing drops a path the tree does not hold.
const NARROWED_SOURCE = 'scripts/lint/lint-related.ts'

function kept(exit_code: number): TreeVerdict {
	return { tree: 'b'.repeat(64), exit_code, tail: '\nkept lint tail\n', at: 'then' }
}

function written_output(): string {
	return vi
		.mocked(process.stdout.write)
		.mock.calls.map((call) => String(call[0]))
		.join('')
}

beforeEach(() => {
	vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
	vi.mocked(git_command.repository_root).mockResolvedValue(process.cwd())
	vi.mocked(scoped_green.read_before).mockResolvedValue(BEFORE_TREE)
})

describe('lint_related.run_related_lint on a tree it already answered for', () => {
	it('lints nothing and prints the kept green verdict', async () => {
		vi.mocked(tree_verdict.read).mockReturnValue(kept(0))

		await expect(lint_related.run_related_lint([])).resolves.toBe(0)

		expect(tree_verdict.read).toHaveBeenCalledWith(BEFORE_TREE, expect.any(String))
		expect(lint_parallel.run_lint_checks).not.toHaveBeenCalled()
		expect(lint_parallel.run_lint_parallel_checks).not.toHaveBeenCalled()
		expect(scoped_green.record_if_green).not.toHaveBeenCalled()
		expect(written_output()).toBe(
			`reused: tree ${'b'.repeat(12)} green at then\n\nkept lint tail\n`,
		)
	})

	it('answers a kept red verdict red without linting', async () => {
		vi.mocked(tree_verdict.read).mockReturnValue(kept(FAILED))

		await expect(lint_related.run_related_lint([])).resolves.toBe(FAILED)

		expect(lint_parallel.run_lint_parallel_checks).not.toHaveBeenCalled()
		expect(written_output()).toContain(' red at then — remove ')
	})
})

describe('lint_related.run_related_lint on a tree it has not answered for', () => {
	it('keeps the tail it printed for a re-run on the same tree', async () => {
		vi.mocked(tree_verdict.read).mockReturnValue(undefined)
		vi.mocked(lint_parallel.run_lint_parallel_checks).mockResolvedValue(0)

		await expect(lint_related.run_related_lint([])).resolves.toBe(0)

		const [entry] = vi.mocked(tree_verdict.record).mock.calls[0] ?? []

		expect(entry).toMatchObject({ before: BEFORE_TREE, exit_code: 0 })
		expect(entry?.tail).toContain('lint:related passed')
		expect(written_output()).toContain(entry?.tail)
	})
})

// joshuafolkken/kit#5712: each fresh run names the targets its timing line reports.
describe('lint_related.run_related_lint — the timing line it asks for', () => {
	const LABEL = 'josh lint:related'

	it('names the whole tree on the cold fallback', async () => {
		await lint_related.run_related_lint([])

		expect(lint_parallel.run_lint_parallel_checks).toHaveBeenCalledExactlyOnceWith({
			warm_daemon: false,
			timing: { label: LABEL, targets: 'whole tree' },
		})
	})

	it('names the file count on the warm narrowed run', async () => {
		vi.mocked(changed_paths.read_changed_paths).mockResolvedValueOnce([NARROWED_SOURCE])

		await lint_related.run_related_lint([])

		expect(vi.mocked(lint_parallel.run_lint_checks).mock.calls[0]?.[3]).toStrictEqual({
			warm_daemon: true,
			timing: { label: LABEL, targets: '1 file(s)' },
			call: { caller: 'lint:related', files: 1 },
		})
	})
})
