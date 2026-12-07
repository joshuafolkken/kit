import path from 'node:path'
import { scoped_green } from '#scripts/gate/scoped-green'
import { change_base } from '#scripts/git/change-base'
import { changed_paths } from '#scripts/git/changed-paths'
import { git_command } from '#scripts/git/git-command'
import { review_stamps } from '#scripts/review/review-stamps'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { test_read_map, type ReadMap } from './test-read-map'
import { test_read_trace } from './test-read-trace'
import { test_related } from './test-related'
import { test_related_claim } from './test-related-claim'
import { test_related_record } from './test-related-record'
import { test_related_run } from './test-related-run'
import { test_related_verdict } from './test-related-verdict'
import { test_unit_guard } from './test-unit-guard'

vi.mock('#scripts/git/git-command', () => ({ git_command: { repository_root: vi.fn() } }))
vi.mock('#scripts/git/changed-paths', () => ({
	changed_paths: {
		read_changed_paths: vi.fn(),
		read_changed_since: vi.fn(),
		read_held_at: vi.fn(),
	},
}))
vi.mock('./test-unit-guard', () => ({
	test_unit_guard: { is_running: vi.fn(), run_guarded_vitest: vi.fn() },
}))
// Mocked for the reason `test-related.test.ts` gives: the real one writes this checkout's record.
vi.mock('#scripts/gate/scoped-green', () => ({
	scoped_green: { read_before: vi.fn(), record_if_green: vi.fn() },
}))
// No green record, so every case reads the whole branch change.
vi.mock(import('#scripts/gate/since-green'), async (import_original) => {
	const { since_green } = await import_original()
	const no_record = { fallback: since_green.FALLBACK.NO_RECORD }

	return { since_green: { ...since_green, read_verdict: vi.fn(async () => no_record) } }
})
vi.mock('./test-related-claim', () => ({ test_related_claim: { with_unit_claim: vi.fn() } }))
vi.mock('#scripts/git/change-base', () => ({ change_base: { resolved_through_merge: vi.fn() } }))

const REPOSITORY_ROOT = process.cwd()
// A real module of this tree, so its same-named test is found on disk.
const CHANGED_SOURCE = path.join('scripts', 'test', 'test-related-touched.ts')
const SAME_NAMED_TEST = path.join(
	REPOSITORY_ROOT,
	'scripts',
	'test',
	'test-related-touched.test.ts',
)
const TOUCHED = '--touched'
const SHARED_FIXTURE = 'scripts/run/cut/run-cut-cli-fixture.ts'
const FIXTURE_CONSUMER = path.join(REPOSITORY_ROOT, 'scripts/run/cut/run-cut-cli.test.ts')

const BASE = 'base-commit'
// No base, so the verdict's own record skips its unmoved check.
const GATE_TREE = { files: {}, base: undefined }
const BOARD = 'scripts/run/board'
const GLYPHS_TEST = `${BOARD}/theme/run-board-theme-glyphs.test.ts`
const BOARD_MAP: ReadMap = {
	version: test_read_map.MAP_VERSION,
	commit: BASE,
	dirty: {},
	change: [],
	directories: [BOARD],
	readers: { [test_read_trace.read_key(BOARD, 'listing')]: [GLYPHS_TEST] },
}

const mocked_record = vi.spyOn(test_related_record, 'record_run')

async function touched_arguments(file: string): Promise<ReadonlyArray<string>> {
	await test_related.run_related_tests([TOUCHED, file])

	return vi.mocked(test_unit_guard.run_guarded_vitest).mock.calls[0]?.[1] ?? []
}

beforeEach(() => {
	vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
	vi.mocked(git_command.repository_root).mockResolvedValue(REPOSITORY_ROOT)
	vi.mocked(changed_paths.read_changed_paths).mockResolvedValue([CHANGED_SOURCE])
	vi.mocked(test_unit_guard.run_guarded_vitest).mockResolvedValue(0)
	vi.mocked(test_unit_guard.is_running).mockReturnValue(true)
	vi.mocked(test_related_claim.with_unit_claim).mockImplementation(
		async (_files, run) => await run(),
	)
	mocked_record.mockResolvedValue()
	// No map unless a case gives one, so no case reads this machine's recording.
	vi.spyOn(test_read_map, 'read_map').mockReturnValue(undefined)
	vi.mocked(change_base.resolved_through_merge).mockResolvedValue(BASE)
	vi.mocked(changed_paths.read_held_at).mockResolvedValue([])
})

// A red touched run drops its record; the real one would remove this checkout's stamp.
beforeEach(() => {
	vi.spyOn(review_stamps.test_related_touched_stamp, 'remove').mockImplementation(() => undefined)
})

// joshuafolkken/kit#5237: the implementation loop's narrow re-check.
describe('test_related.run_related_tests — a shared fixture touched run', () => {
	it('fails early when a changed shared fixture breaks its consumer (ac-5467a9e8)', async () => {
		vi.mocked(changed_paths.read_changed_paths).mockResolvedValue([SHARED_FIXTURE])
		vi.mocked(test_unit_guard.run_guarded_vitest).mockResolvedValue(1)

		const code = await test_related.run_related_tests([TOUCHED])
		const [, args] = vi.mocked(test_unit_guard.run_guarded_vitest).mock.calls[0] ?? []

		expect(args).toContain(FIXTURE_CONSUMER)
		expect(code).toBe(1)
	})

	it('keeps fixture runs separate from the full-reach record (ac-9b0d3652)', async () => {
		vi.mocked(changed_paths.read_changed_paths).mockResolvedValue([SHARED_FIXTURE])

		await test_related.run_related_tests([TOUCHED])

		expect(mocked_record).toHaveBeenCalledWith(
			expect.objectContaining({
				kind: 'touched',
				scope: expect.objectContaining({ mode: 'related' }),
			}),
			expect.anything(),
		)
		expect(scoped_green.record_if_green).toHaveBeenCalledWith(review_stamps.test_related_stamp, {
			before: undefined,
			exit_code: 0,
			target: test_related_verdict.touched_target(),
		})
	})
})

describe('test_related.run_related_tests — a --touched run', () => {
	it('runs the same-named tests of the changed module, never handing --touched to vitest', async () => {
		await test_related.run_related_tests([TOUCHED])

		const [, vitest_arguments] = vi.mocked(test_unit_guard.run_guarded_vitest).mock.calls[0] ?? []

		expect(vitest_arguments).toContain(SAME_NAMED_TEST)
		expect(vitest_arguments).not.toContain(TOUCHED)
	})

	it('reads the tree for its separate review-fix record', async () => {
		await test_related.run_related_tests([TOUCHED])

		expect(scoped_green.read_before).toHaveBeenCalledWith([])
		expect(scoped_green.record_if_green).toHaveBeenCalledWith(review_stamps.test_related_stamp, {
			before: undefined,
			exit_code: 0,
			target: test_related_verdict.touched_target(),
		})
	})

	it('records the run in the lane ledger as touched', async () => {
		await test_related.run_related_tests([TOUCHED])

		expect(mocked_record).toHaveBeenCalledWith(
			expect.objectContaining({ kind: 'touched' }),
			expect.anything(),
		)
	})

	it('reads its change from explicit file arguments when given', async () => {
		await test_related.run_related_tests([TOUCHED, CHANGED_SOURCE])

		expect(changed_paths.read_changed_paths).not.toHaveBeenCalled()
		expect(test_unit_guard.run_guarded_vitest).toHaveBeenCalledOnce()
	})
})

// joshuafolkken/kit#9163: a touched run's gate tree lets the full-reach run reuse its passes.
describe('test_related.run_related_tests — a --touched run keeping its gate tree', () => {
	const NARROWED = ['-t', 'x']

	// The keep itself is stubbed: its real record reads this checkout's tree.
	beforeEach(() => {
		vi.mocked(scoped_green.read_before).mockResolvedValueOnce(GATE_TREE)
		vi.spyOn(test_related_run, 'run_and_keep').mockResolvedValue(0)
	})

	afterEach(() => {
		vi.mocked(test_related_run.run_and_keep).mockRestore()
	})

	it('keeps the gate tree for an unflagged run', async () => {
		await test_related.run_related_tests([TOUCHED])

		expect(test_related_run.run_and_keep).toHaveBeenCalledWith(expect.anything(), [], GATE_TREE)
	})

	it('keeps no gate tree when a vitest flag narrows the run', async () => {
		await test_related.run_related_tests([TOUCHED, ...NARROWED])

		expect(test_related_run.run_and_keep).toHaveBeenCalledWith(
			expect.anything(),
			NARROWED,
			undefined,
		)
	})
})

// joshuafolkken/kit#8275: a test enumerating a directory imports no file added there, so the touched
// run takes the map's listers of a directory whose entries moved — never for an edit in place.
describe('test_related.run_related_tests — a --touched run with a read map', () => {
	const ADDED = `${BOARD}/run-board-added.ts`
	const EDITED = `${BOARD}/run-board-cells.ts`
	const GLYPHS = path.join(REPOSITORY_ROOT, GLYPHS_TEST)

	beforeEach(() => {
		vi.spyOn(test_read_map, 'read_map').mockReturnValue(BOARD_MAP)
	})

	it('runs the test listing the directory a file was added to', async () => {
		expect(await touched_arguments(ADDED)).toContain(GLYPHS)
	})

	it('leaves the lister out for an edit in place the change base held', async () => {
		vi.mocked(changed_paths.read_held_at).mockResolvedValue([EDITED])

		expect(await touched_arguments(EDITED)).not.toContain(GLYPHS)
	})

	it('counts every changed file as moved when no change base resolves', async () => {
		vi.mocked(changed_paths.read_held_at).mockResolvedValue([EDITED])
		vi.mocked(change_base.resolved_through_merge).mockResolvedValue(undefined)

		expect(await touched_arguments(EDITED)).toContain(GLYPHS)
	})
})
