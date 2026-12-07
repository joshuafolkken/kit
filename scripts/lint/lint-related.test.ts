import path from 'node:path'
import { document_checks } from '#scripts/document/document-checks'
import { unused_members_check } from '#scripts/exports/unused-members-check'
import { gate_labels } from '#scripts/gate/gate-labels'
import { metrics_totals } from '#scripts/gate/metrics-totals'
import { scoped_green } from '#scripts/gate/scoped-green'
import { since_green } from '#scripts/gate/since-green'
import { structural_checks } from '#scripts/gate/structural-checks'
import { changed_paths } from '#scripts/git/changed-paths'
import { git_command } from '#scripts/git/git-command'
import { ESLINT_RELATED_CACHE_FILE } from '#scripts/josh/josh-command-types'
import { status_icons } from '#scripts/lib/status-icons'
import { review_stamps } from '#scripts/review/review-stamps'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lint_parallel } from './lint-parallel'
import { lint_related } from './lint-related'

vi.mock('./format-steps', () => ({ format_steps: { run_scoped: vi.fn(async () => 0) } }))

vi.mock('#scripts/git/git-command', () => ({ git_command: { repository_root: vi.fn() } }))
vi.mock('#scripts/git/changed-paths', () => ({ changed_paths: { read_changed_paths: vi.fn() } }))
vi.mock('./lint-parallel', () => ({
	lint_parallel: {
		run_lint_checks: vi.fn(),
		run_lint_parallel_checks: vi.fn(),
		with_import_cycles: vi.fn(async (lint: Promise<number>) => await lint),
	},
}))
// **Mocked rather than exercised, because the real one writes the record this checkout's own run
// relies on** (joshuafolkken/kit#1511) — the second-writer trap joshuafolkken/kit#1437 closed for the
// gate records. What belongs to this suite is that the recorder is reached with this run's verdict
// and its arguments; what the recorder then does with them is `scoped-green.test.ts`.
vi.mock('#scripts/gate/scoped-green', () => ({
	scoped_green: { is_unmoved: vi.fn(), read_before: vi.fn(), record_if_green: vi.fn() },
}))
// Mocked so no case reads this checkout's real green record; unset, it answers "read the whole branch".
vi.mock(import('#scripts/gate/since-green'), async (import_original) => {
	const { since_green: real } = await import_original()
	const no_record = { fallback: real.FALLBACK.NO_RECORD }

	return { since_green: { ...real, describe: vi.fn(), read_verdict: vi.fn(async () => no_record) } }
})
// Mocked so the verdict is the mocked lint's alone, never this checkout's real document sizes — an
// unrelated document over its ceiling mid-work failed the whole-tree fallback case here
// (joshuafolkken/kit#3208). The ceilings are the suites of the checks `document-checks.ts` runs.
vi.mock('#scripts/document/document-checks', () => ({
	document_checks: { check_all: vi.fn(), check_files: vi.fn() },
}))
// Mocked so no case scans this checkout's real program; the scan is `unused-members-check.test.ts`.
vi.mock('#scripts/exports/unused-members-check', () => ({
	unused_members_check: { spawn_unused_members: vi.fn() },
}))
// Mocked so no case spawns this checkout's real guard tests; what they report is
// `structural-checks.test.ts`.
// The reuse of a green record is `lint-related-reuse.test.ts`'s; here every stage runs.
vi.mock('./eslint-reuse', () => ({
	eslint_reuse: { reusing_stage: vi.fn(async (run: () => Promise<unknown>) => await run()) },
}))
vi.mock('#scripts/gate/structural-checks', () => ({
	structural_checks: { run_structural: vi.fn(async () => 0), is_due: vi.fn(() => true) },
}))
// Mocked so a call that brought the totals pass back is caught rather than run (joshuafolkken/kit#7823).
vi.mock('#scripts/gate/metrics-totals', () => ({
	metrics_totals: { rerecord: vi.fn(), totals_check: vi.fn(), totals_refusal: vi.fn() },
}))

const mocked_root = vi.mocked(git_command.repository_root)
const mocked_changed = vi.mocked(changed_paths.read_changed_paths)
const mocked_scoped = vi.mocked(lint_parallel.run_lint_checks)
const mocked_whole_tree = vi.mocked(lint_parallel.run_lint_parallel_checks)
const mocked_record = vi.mocked(scoped_green.record_if_green)
const mocked_before = vi.mocked(scoped_green.read_before)
const mocked_byte_all = vi.mocked(document_checks.check_all)
const mocked_byte_files = vi.mocked(document_checks.check_files)
const mocked_unused = vi.mocked(unused_members_check.spawn_unused_members)
const mocked_structural = vi.mocked(structural_checks.run_structural)

// joshuafolkken/kit#1298: the narrowed run is only worth having if the fallbacks reach the whole
// tree rather than checking nothing, so both branches are asserted by which runner they called.

// Real paths in this repository, because the CLI drops a path the tree does not hold — a fixture
// name would be filtered out before the assertion could see it.
const REPOSITORY_ROOT = process.cwd()
const CHANGED_SOURCE = path.join('scripts', 'lint', 'lint-related.ts')
const ABSOLUTE_SOURCE = path.join(REPOSITORY_ROOT, CHANGED_SOURCE)
const MISSING_FILE = 'no-such-file.ts'
const GIT_FAILURE = 'not a git repository'
const FAILED = 1

// The reading taken before the linters start, which the recorder compares against the tree afterwards.
const BEFORE_TREE = { files: { [CHANGED_SOURCE]: 'digest' }, base: 'a22b3479' }

function written_output(): string {
	return vi
		.mocked(process.stdout.write)
		.mock.calls.map((call) => String(call[0]))
		.join('')
}

function expect_recorded(exit_code: number): void {
	expect(mocked_record).toHaveBeenCalledWith(review_stamps.lint_related_stamp, {
		before: BEFORE_TREE,
		exit_code,
	})
}

// joshuafolkken/kit#5162: the verdict closes the run, naming the stage that failed.
function last_line(): string | undefined {
	return written_output().trimEnd().split('\n').at(-1)
}

function eslint_arguments(): ReadonlyArray<string> {
	return mocked_scoped.mock.calls[0]?.[1] ?? []
}

// The checks a green lint goes on to, each green unless a case says otherwise.
function green_checks_after_lint(): void {
	mocked_byte_all.mockReturnValue(0)
	mocked_byte_files.mockReturnValue(0)
	mocked_unused.mockResolvedValue({ exit_code: 0, output: '' })
}

beforeEach(() => {
	vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
	mocked_root.mockResolvedValue(REPOSITORY_ROOT)
	mocked_changed.mockResolvedValue([CHANGED_SOURCE])
	mocked_scoped.mockResolvedValue(0)
	mocked_whole_tree.mockResolvedValue(0)
	// As the real one: any argument reads no tree (`scoped-green.test.ts`).
	mocked_before.mockImplementation(async (argv) => (argv.length === 0 ? BEFORE_TREE : undefined))
	green_checks_after_lint()
})

// joshuafolkken/kit#7823: the totals pass cost a green bare run about 12 s; run:review's open and the
// gate stop on a grown total, so the loop measures none.
describe('lint_related.run_related_lint — the metrics totals', () => {
	it('runs no metrics totals pass on a green bare run', async () => {
		await expect(lint_related.run_related_lint([])).resolves.toBe(0)

		for (const member of Object.values(metrics_totals)) expect(member).not.toHaveBeenCalled()
		expect(written_output()).not.toContain('metrics')
	})
})

describe('lint_related.run_related_lint — the green record', () => {
	it('reads the tree before the linters start, so a mid-run edit is visible afterwards', async () => {
		await lint_related.run_related_lint([])

		expect(mocked_before.mock.invocationCallOrder[0]).toBeLessThan(
			mocked_scoped.mock.invocationCallOrder[0] ?? 0,
		)
	})

	it('hands the recorder that reading and this run’s verdict', async () => {
		await lint_related.run_related_lint([])

		expect_recorded(0)
	})

	it('hands the recorder a failing verdict rather than deciding for it', async () => {
		mocked_scoped.mockResolvedValue(FAILED)

		await lint_related.run_related_lint([])

		expect_recorded(FAILED)
	})

	it('records the whole-tree fallback too, since it is a superset of the changed files', async () => {
		mocked_changed.mockResolvedValue([])

		await lint_related.run_related_lint([])

		expect(mocked_whole_tree).toHaveBeenCalled()
		expect_recorded(0)
	})
})

describe('lint_related.run_related_lint', () => {
	it('narrows both linters to the changed files', async () => {
		await lint_related.run_related_lint([])

		expect(mocked_whole_tree).not.toHaveBeenCalled()
		expect(mocked_scoped.mock.calls[0]?.[0]).toContain(ABSOLUTE_SOURCE)
		expect(eslint_arguments()).toContain(ABSOLUTE_SOURCE)
		expect(mocked_scoped.mock.calls[0]?.[2]).toBe(ESLINT_RELATED_CACHE_FILE)
	})

	// joshuafolkken/kit#4358: the between-edits loop reaches the lane's warm eslint daemon.
	it('asks for the warm eslint daemon on the narrowed run', async () => {
		await lint_related.run_related_lint([])

		expect(mocked_scoped.mock.calls[0]?.[3]).toMatchObject({ warm_daemon: true })
	})

	it('reports the narrowing it applied before either linter starts', async () => {
		await lint_related.run_related_lint([])

		expect(written_output()).toContain(CHANGED_SOURCE)
		expect(last_line()).toBe(`${status_icons.PASS_ICON} josh lint:related passed`)
	})

	it('checks the whole tree when the changed files could not be read', async () => {
		mocked_changed.mockRejectedValue(new Error(GIT_FAILURE))

		await lint_related.run_related_lint([])

		expect(mocked_whole_tree).toHaveBeenCalledOnce()
		expect(mocked_scoped).not.toHaveBeenCalled()
		expect(written_output()).toContain('checking the whole tree instead')
	})

	it('checks the whole tree rather than nothing when no changed file is one it reads', async () => {
		mocked_changed.mockResolvedValue(['logo.png'])

		await lint_related.run_related_lint([])

		expect(mocked_whole_tree).toHaveBeenCalledOnce()
	})

	it('returns the exit code the linters reported', async () => {
		mocked_scoped.mockResolvedValue(FAILED)

		await expect(lint_related.run_related_lint([])).resolves.toBe(FAILED)
		expect(last_line()).toBe(`${status_icons.FAIL_ICON} josh lint:related failed: lint`)
	})
})

// joshuafolkken/kit#8887: its green stands in for the gate's lint, which reads the import cycles.
describe('lint_related.run_related_lint — the import cycles', () => {
	it('fails the lint on an import cycle the linters passed', async () => {
		vi.mocked(lint_parallel.with_import_cycles).mockResolvedValueOnce(FAILED)

		await expect(lint_related.run_related_lint([])).resolves.toBe(FAILED)
		expect(lint_parallel.with_import_cycles).toHaveBeenCalledOnce()
		expect(last_line()).toBe(`${status_icons.FAIL_ICON} josh lint:related failed: lint`)
	})
})

describe('lint_related.run_related_lint — the document checks', () => {
	// The unused member check (joshuafolkken/kit#4645) falls back with it, to the whole program.
	it('checks every budgeted document when lint fell back to the whole tree', async () => {
		mocked_changed.mockResolvedValue([])

		await lint_related.run_related_lint([])

		expect(mocked_byte_all).toHaveBeenCalledWith(REPOSITORY_ROOT)
		expect(mocked_byte_files).not.toHaveBeenCalled()
		expect(mocked_unused).toHaveBeenCalledWith(REPOSITORY_ROOT, undefined)
	})

	it('checks only the narrowed files when lint was narrowed', async () => {
		await lint_related.run_related_lint([])

		expect(mocked_byte_files.mock.calls[0]?.[0]).toBe(REPOSITORY_ROOT)
		expect(mocked_byte_files.mock.calls[0]?.[1]).toContain(ABSOLUTE_SOURCE)
		expect(mocked_byte_all).not.toHaveBeenCalled()
	})

	it('skips the byte check when lint already failed', async () => {
		mocked_scoped.mockResolvedValue(FAILED)

		await lint_related.run_related_lint([])

		expect(mocked_byte_files).not.toHaveBeenCalled()
	})

	it('returns and records a byte-check failure after a green lint, before the unused member check', async () => {
		mocked_byte_files.mockReturnValue(FAILED)
		mocked_unused.mockResolvedValue({ exit_code: FAILED, output: '' })

		await expect(lint_related.run_related_lint([])).resolves.toBe(FAILED)
		expect(last_line()).toBe(`${status_icons.FAIL_ICON} josh lint:related failed: documents`)
		expect_recorded(FAILED)
	})
})

// joshuafolkken/kit#4645: an unused namespace member is reported in the loop rather than first at
// the detached ship's pre-detach gate.
describe('lint_related.run_related_lint — the unused namespace member check', () => {
	it('narrows the check to the changed files when lint was narrowed', async () => {
		await lint_related.run_related_lint([])

		expect(mocked_unused.mock.calls[0]?.[0]).toBe(REPOSITORY_ROOT)
		expect(mocked_unused.mock.calls[0]?.[1]).toContain(ABSOLUTE_SOURCE)
	})

	it('returns an unused member it found as the run’s failure', async () => {
		mocked_unused.mockResolvedValue({ exit_code: FAILED, output: '' })

		await expect(lint_related.run_related_lint([])).resolves.toBe(FAILED)
		expect(last_line()).toBe(`${status_icons.FAIL_ICON} josh lint:related failed: unused members`)
	})
})

// joshuafolkken/kit#4643: the structural checks a ship stopped on, answered beside the lint.
describe('lint_related.run_related_lint — the structural checks', () => {
	it('runs them over the scope the lint read, before the lint finishes', async () => {
		await lint_related.run_related_lint([])

		expect(mocked_structural.mock.calls[0]?.[0].files).toContain(ABSOLUTE_SOURCE)
		expect(mocked_structural.mock.calls[0]?.[1]).toBe(REPOSITORY_ROOT)
		expect(mocked_structural.mock.invocationCallOrder[0]).toBeLessThan(
			mocked_scoped.mock.invocationCallOrder[0] ?? 0,
		)
	})

	it('returns and records a structural failure after a green lint, skipping the byte check', async () => {
		mocked_structural.mockResolvedValueOnce(FAILED)

		await expect(lint_related.run_related_lint([])).resolves.toBe(FAILED)
		expect(mocked_byte_files).not.toHaveBeenCalled()
		expect_recorded(FAILED)
	})
})

describe('lint_related.run_related_lint — what it is told to narrow by', () => {
	it('prefers explicit file arguments over the git reading', async () => {
		await lint_related.run_related_lint([CHANGED_SOURCE])

		expect(mocked_changed).not.toHaveBeenCalled()
		expect(eslint_arguments()).toContain(ABSOLUTE_SOURCE)
	})

	// Round 2 of joshuafolkken/kit#1298: without this, a refactor that drops the call discards
	// `--fix` again with the whole suite still green.
	it('names a flag it did not forward, because the two linters take different ones', async () => {
		await lint_related.run_related_lint(['--fix'])

		expect(written_output()).toContain('--fix')
		expect(eslint_arguments()).not.toContain('--fix')
	})

	it('refuses file arguments it cannot use instead of checking the whole tree', async () => {
		const exit_code = await lint_related.run_related_lint([`${MISSING_FILE} ${MISSING_FILE}`])

		expect(exit_code).toBe(1)
		expect(written_output()).toContain('did not split')
		expect(mocked_whole_tree).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#4393: a ship retry re-linted the whole branch diff. A bare run now lints only what
// moved since its last green run, and the whole branch change wherever that cannot be told.
describe('lint_related.run_related_lint — since the last green run', () => {
	const other_source = path.join(REPOSITORY_ROOT, 'scripts', 'lint', 'lint-related-scope.ts')

	beforeEach(() => {
		vi.mocked(since_green.describe).mockReturnValue('since its last green run')
		mocked_changed.mockResolvedValue([CHANGED_SOURCE, path.relative(REPOSITORY_ROOT, other_source)])
	})

	// joshuafolkken/kit#4655: the tree read for the record is the one handed over, so a bare run reads
	// it once — `since-green.test.ts` pins that a handed tree is not read again.
	it('lints only the files moved since its own green record, read on the record’s tree', async () => {
		vi.mocked(since_green.read_verdict).mockResolvedValue({
			parts: { changed: [CHANGED_SOURCE], synced: [] },
		})

		await lint_related.run_related_lint([])

		expect(since_green.read_verdict).toHaveBeenCalledWith(
			review_stamps.lint_related_stamp,
			gate_labels.LINT_LABEL,
			{ tree: BEFORE_TREE },
		)
		expect(eslint_arguments()).toContain(ABSOLUTE_SOURCE)
		expect(eslint_arguments()).not.toContain(other_source)
	})

	it('lints the whole branch change when nothing moved is lintable', async () => {
		vi.mocked(since_green.read_verdict).mockResolvedValue({
			parts: { changed: ['assets/logo.png'], synced: [] },
		})

		await lint_related.run_related_lint([])

		expect(eslint_arguments()).toEqual(expect.arrayContaining([ABSOLUTE_SOURCE, other_source]))
	})

	it('never consults the record for explicit file arguments', async () => {
		await lint_related.run_related_lint([CHANGED_SOURCE])

		expect(since_green.read_verdict).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#4593: a re-run with no edit since its green run re-linted the whole branch diff.
describe('lint_related.run_related_lint — nothing moved since the last green run', () => {
	it('returns green without starting a linter or the byte check', async () => {
		vi.mocked(since_green.read_verdict).mockResolvedValue({ parts: { changed: [], synced: [] } })

		await expect(lint_related.run_related_lint([])).resolves.toBe(0)
		expect(mocked_scoped).not.toHaveBeenCalled()
		expect(mocked_whole_tree).not.toHaveBeenCalled()
		expect(mocked_byte_files).not.toHaveBeenCalled()
		expect(written_output()).toContain(since_green.UNMOVED_REASON)
	})

	// A main sync can move the base while moving no path; a record left on the old base refuses the gate.
	it('still hands the recorder its green verdict, so the record follows a moved base', async () => {
		vi.mocked(since_green.read_verdict).mockResolvedValue({ parts: { changed: [], synced: [] } })

		await lint_related.run_related_lint([])

		expect_recorded(0)
	})

	// No record (a red run writes none, `scoped-green.test.ts`), other inputs, or a moved configuration
	// all answer `undefined` (`since-green.test.ts`).
	it('lints the branch change when the record cannot vouch for this tree', async () => {
		vi.mocked(since_green.read_verdict).mockResolvedValue({
			fallback: since_green.FALLBACK.NO_RECORD,
		})

		await lint_related.run_related_lint([])

		expect(eslint_arguments()).toContain(ABSOLUTE_SOURCE)
		expect(mocked_record).toHaveBeenCalledOnce()
	})
})
