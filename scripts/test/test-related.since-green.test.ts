import path from 'node:path'
import { gate_labels } from '#scripts/gate/gate-labels'
import type { MovedParts } from '#scripts/gate/moved-paths'
import { since_green } from '#scripts/gate/since-green'
import { changed_paths } from '#scripts/git/changed-paths'
import { git_command } from '#scripts/git/git-command'
import { review_stamps } from '#scripts/review/review-stamps'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { test_read_map } from './test-read-map'
import { test_read_trace } from './test-read-trace'
import { test_related } from './test-related'
import { test_related_record } from './test-related-record'
import { test_related_synced, type SyncedSplit } from './test-related-synced'
import { test_unit_guard } from './test-unit-guard'

// joshuafolkken/kit#4393: a ship retry re-ran every test the whole branch diff reaches. A bare run now
// reads only what moved since its last green run, plus the change since the test-read map's tree.

vi.mock('#scripts/git/git-command', () => ({ git_command: { repository_root: vi.fn() } }))
vi.mock('#scripts/git/changed-paths', () => ({
	changed_paths: {
		read_changed_paths: vi.fn(),
		read_changed_since: vi.fn(),
		read_held_at: vi.fn(),
	},
}))
vi.mock('./related-heavy-tests', () => ({ related_heavy_tests: { exclude_flags: () => [] } }))
// The selection walks no import graph here; what it selects is `test-related-select.test.ts`.
vi.mock('./test-pinned-reach')
// No test names a moved document: the search lists and reads every test, which `test-document-readers.test.ts` covers.
vi.mock('./test-document-readers', () => ({
	test_document_readers: { readers_of: vi.fn(async () => new Map()) },
}))
vi.mock('./test-related-select', async () => await import('./test-related-select-fixture'))
vi.mock('./test-unit-guard', () => ({
	test_unit_guard: { is_running: vi.fn(), run_guarded_vitest: vi.fn() },
}))
// Mocked so no case writes the record this checkout's own run relies on (joshuafolkken/kit#1511).
vi.mock('#scripts/gate/scoped-green', () => ({
	scoped_green: { read_before: vi.fn(), record_if_green: vi.fn() },
}))
// The reasons and lines are the real ones, since the cases below assert the lines they print.
vi.mock(import('#scripts/gate/since-green'), async (import_original) => {
	const original = await import_original()

	return { since_green: { ...original.since_green, describe: vi.fn(), read_verdict: vi.fn() } }
})

// What moved since the green record, or `undefined` for none.
function moved_to(parts?: MovedParts): void {
	vi.mocked(since_green.read_verdict).mockResolvedValue(
		parts === undefined ? { fallback: since_green.FALLBACK.NO_RECORD } : { parts },
	)
}

const mocked_changed = vi.mocked(changed_paths.read_changed_paths)
const mocked_run = vi.mocked(test_unit_guard.run_guarded_vitest)

// Real paths, because the CLI drops a path the tree does not hold.
const REPOSITORY_ROOT = process.cwd()
const FIXED_SOURCE = path.join('scripts', 'test', 'test-related.ts')
const UNTOUCHED_SOURCE = path.join('scripts', 'test', 'test-related-scope.ts')
const BRANCH_TEST = path.join('scripts', 'test', 'test-related.test.ts')
// A real source whose text names `FIXED_SOURCE`, and a real test whose text does not.
const NAMING_SOURCE = path.join('scripts', 'test', 'test-related-main.ts')
const SCOPE_TEST = path.join('scripts', 'test', 'test-related-scope-triggers.test.ts')
const NARROWING_LINE = 'since its last green run'
const MAP_TREE = 'f00dcafe'
const READER = path.join('scripts', 'review', 'review-tree.ts')
const APPROVALS = path.join('.josh', 'metrics-accepted')
const PRUNED_TREE = new Error('bad object')
const NOT_A_REPOSITORY = new Error('not a git repository')

type ReadMap = ReturnType<typeof test_read_map.read_map>

function map_with(readers: Record<string, Array<string>>): ReadMap {
	return {
		version: test_read_map.MAP_VERSION,
		commit: MAP_TREE,
		dirty: {},
		change: [],
		directories: [],
		readers,
	}
}

// What moved with nothing brought in by a main sync.
function changed_only(...changed: Array<string>): MovedParts {
	return { changed, synced: [] }
}

function vitest_arguments(): ReadonlyArray<string> {
	return mocked_run.mock.calls[0]?.[1] ?? []
}

const WHOLE_BRANCH = [
	'related',
	path.resolve(FIXED_SOURCE),
	path.resolve(UNTOUCHED_SOURCE),
	path.resolve(BRANCH_TEST),
	'--run',
]

beforeEach(() => {
	vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
	vi.mocked(git_command.repository_root).mockResolvedValue(REPOSITORY_ROOT)
	vi.mocked(changed_paths.read_changed_since).mockResolvedValue([BRANCH_TEST])
	vi.mocked(changed_paths.read_held_at).mockResolvedValue([])
	vi.mocked(test_unit_guard.is_running).mockReturnValue(true)
	vi.mocked(since_green.describe).mockReturnValue(NARROWING_LINE)
	vi.spyOn(test_read_map, 'read_map').mockReturnValue(map_with({}))
	mocked_changed.mockResolvedValue([FIXED_SOURCE, UNTOUCHED_SOURCE, BRANCH_TEST])
	mocked_run.mockResolvedValue(0)
})

describe('test_related.run_related_tests — since the last green run', () => {
	it('reads the moved files from its own green record', async () => {
		moved_to(changed_only(FIXED_SOURCE))

		await test_related.run_related_tests([])

		expect(since_green.read_verdict).toHaveBeenCalledWith(
			review_stamps.test_related_stamp,
			gate_labels.UNIT_LABEL,
		)
	})

	it('narrows to the moved files and the change since the map, leaving an untouched source out', async () => {
		moved_to(changed_only(FIXED_SOURCE))

		await test_related.run_related_tests([])

		expect(vitest_arguments()).toEqual([
			'related',
			path.resolve(FIXED_SOURCE),
			path.resolve(BRANCH_TEST),
			'--run',
		])
	})

	it('runs no tests when nothing moved since the green run', async () => {
		moved_to(changed_only())

		await expect(test_related.run_related_tests([])).resolves.toBe(0)

		expect(mocked_run).not.toHaveBeenCalled()
		expect(vi.mocked(process.stdout.write)).toHaveBeenCalledWith(
			expect.stringContaining('nothing moved since its last green run'),
		)
	})

	it('says it narrowed since the green run before vitest starts', async () => {
		moved_to(changed_only(FIXED_SOURCE))

		await test_related.run_related_tests([])

		expect(vi.mocked(process.stdout.write)).toHaveBeenCalledWith(`${NARROWING_LINE}\n`)
	})
})

describe('test_related.run_related_tests — reading the whole branch instead', () => {
	it('reads the whole branch change when there is nothing to narrow by', async () => {
		vi.mocked(test_read_map.read_map).mockReturnValue(undefined)
		moved_to()

		await test_related.run_related_tests([])

		expect(vitest_arguments()).toEqual(WHOLE_BRANCH)
	})

	it('reads the whole branch change when no test-read map covers the moved files', async () => {
		vi.mocked(test_read_map.read_map).mockReturnValue(undefined)
		moved_to(changed_only(FIXED_SOURCE))

		await test_related.run_related_tests([])

		expect(vitest_arguments()).toEqual(WHOLE_BRANCH)
	})

	it("reads the whole branch change when the map's tree can no longer be diffed", async () => {
		vi.mocked(changed_paths.read_changed_since).mockRejectedValue(PRUNED_TREE)
		moved_to(changed_only(FIXED_SOURCE))

		await test_related.run_related_tests([])

		expect(vitest_arguments()).toEqual(WHOLE_BRANCH)
	})

	it('runs the whole suite when neither change can be read', async () => {
		vi.mocked(changed_paths.read_changed_since).mockRejectedValue(PRUNED_TREE)
		moved_to(changed_only(FIXED_SOURCE))
		mocked_changed.mockRejectedValue(NOT_A_REPOSITORY)

		await test_related.run_related_tests([])

		expect(vitest_arguments()).toEqual(['run'])
	})

	it('never consults the record for explicit file arguments', async () => {
		await test_related.run_related_tests([UNTOUCHED_SOURCE])

		expect(since_green.read_verdict).not.toHaveBeenCalled()
	})
})

// A source that started reading a moved file as data after the map's tree is in no map entry, so an
// untouched test reaching the file through that source is reached only by the source itself.
describe('test_related.run_related_tests — a moved file read through a newer source', () => {
	const document = 'docs/josh-commands.md'
	const document_reader = path.join('scripts', 'test', 'test-related-scope.test.ts')
	// A real source whose text names the document, as a file-system read of it does.
	const document_source = path.join('scripts', 'doctor', 'doctor-logic.ts')

	it('runs the map readers of a moved non-code file and the source changed since the map', async () => {
		vi.mocked(test_read_map.read_map).mockReturnValue(map_with({ [document]: [document_reader] }))
		vi.mocked(changed_paths.read_changed_since).mockResolvedValue([document_source, document])
		mocked_changed.mockResolvedValue([document])
		moved_to(changed_only(document))

		await test_related.run_related_tests([])

		expect(vitest_arguments()).toEqual(
			expect.arrayContaining([path.resolve(document_source), path.resolve(document_reader)]),
		)
	})

	// joshuafolkken/kit#4532: `NAMING_SOURCE` names the moved `test-related.ts`; `UNTOUCHED_SOURCE` does not.
	it('runs only the source changed since the map that names a moved code file', async () => {
		vi.mocked(changed_paths.read_changed_since).mockResolvedValue([UNTOUCHED_SOURCE, NAMING_SOURCE])
		moved_to(changed_only(FIXED_SOURCE))

		await test_related.run_related_tests([])

		expect(vitest_arguments()).toEqual([
			'related',
			path.resolve(FIXED_SOURCE),
			path.resolve(NAMING_SOURCE),
			'--run',
		])
	})

	it('leaves out the source changed since the map that names no moved file', async () => {
		vi.mocked(changed_paths.read_changed_since).mockResolvedValue([UNTOUCHED_SOURCE])
		moved_to(changed_only(FIXED_SOURCE))

		await test_related.run_related_tests([])

		expect(vitest_arguments()).toEqual(['related', path.resolve(FIXED_SOURCE), '--run'])
	})
})

// joshuafolkken/kit#4896: a test changed since the map is main's or another lane's, which CI verified.
describe('test_related.run_related_tests — a test changed since the map', () => {
	it('leaves it out when it names no moved file', async () => {
		vi.mocked(changed_paths.read_changed_since).mockResolvedValue([UNTOUCHED_SOURCE, SCOPE_TEST])
		moved_to(changed_only(FIXED_SOURCE))

		await test_related.run_related_tests([])

		expect(vitest_arguments()).toEqual(['related', path.resolve(FIXED_SOURCE), '--run'])
	})

	// joshuafolkken/kit#4393: the branch's own test runs again on every bare run after a green one.
	it('runs it though it names no moved file when the branch changed it', async () => {
		vi.mocked(changed_paths.read_changed_since).mockResolvedValue([SCOPE_TEST])
		mocked_changed.mockResolvedValue([FIXED_SOURCE, SCOPE_TEST])
		moved_to(changed_only(FIXED_SOURCE))

		await test_related.run_related_tests([])

		expect(vitest_arguments()).toEqual([
			'related',
			path.resolve(FIXED_SOURCE),
			path.resolve(SCOPE_TEST),
			'--run',
		])
	})
})

// joshuafolkken/kit#4572: a sync brought in `.josh/metrics-accepted/<N>.json`, which no recorded test
// read, and the run went to the whole suite as if this branch had added it.
describe('test_related.run_related_tests — a non-code file a main sync brought in', () => {
	const accepted = path.join(APPROVALS, '4527.json')
	const other_accepted = path.join(APPROVALS, '4516.json')

	it('runs no test for it rather than the whole suite', async () => {
		vi.mocked(changed_paths.read_changed_since).mockResolvedValue([accepted])
		moved_to({ changed: [], synced: [accepted] })

		await test_related.run_related_tests([])

		expect(mocked_run).not.toHaveBeenCalled()
	})

	// joshuafolkken/kit#5001: a run record reaches only a test that read it by name, not one beside it.
	it.each([
		['this branch changed it too', [accepted]],
		['the branch change cannot be read', []],
	])('runs no test when %s and a test read beside it', async (_case, changed) => {
		vi.spyOn(test_read_map, 'read_map').mockReturnValue(map_with({ [other_accepted]: [READER] }))
		vi.mocked(changed_paths.read_changed_since).mockResolvedValue([accepted])
		if (changed.length === 0) mocked_changed.mockRejectedValue(NOT_A_REPOSITORY)
		else mocked_changed.mockResolvedValue(changed)
		moved_to({ changed, synced: [accepted] })

		await test_related.run_related_tests([])

		expect(mocked_run).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#4597: a lane child writes `.josh/metrics-accepted/<N>.json` on its own branch, into a
// directory the release pruned from the map's tree, and the run went to the whole suite.
describe('test_related.run_related_tests — a metrics approval file this branch added', () => {
	const accepted = path.join(APPROVALS, '4597.json')
	const metrics_reader = path.join('tools', 'metrics', 'metrics-base.ts')

	beforeEach(() => {
		mocked_changed.mockResolvedValue([accepted])
		moved_to(changed_only(accepted))
		vi.mocked(changed_paths.read_changed_since).mockResolvedValue([accepted])
	})

	// joshuafolkken/kit#5001: a listing of the directory reads the checkout around it, not the record.
	it.each([
		['no recorded test read inside its directory', {}],
		[
			'a module only lists the directory',
			{ [test_read_trace.read_key(APPROVALS, 'listing')]: [metrics_reader] },
		],
	])('runs no test for it when %s', async (_case, readers) => {
		vi.spyOn(test_read_map, 'read_map').mockReturnValue(map_with(readers))

		await test_related.run_related_tests([])

		expect(mocked_run).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#4912: a sync brought in ~430 files, and every test importing a synced module ran
// again, though main's CI had run them against it.
const UNMET: Pick<SyncedSplit, 'meeting' | 'touching'> = { meeting: [], touching: [] }

function split_into(left: Array<string>, shared: Array<string>): void {
	vi.spyOn(test_related_synced, 'split').mockResolvedValue({ left, shared, ...UNMET })
}

describe('test_related.run_related_tests — a code module a main sync brought in', () => {
	beforeEach(() => {
		mocked_changed.mockResolvedValue([FIXED_SOURCE, BRANCH_TEST])
		moved_to({ changed: [FIXED_SOURCE], synced: [UNTOUCHED_SOURCE] })
	})

	// joshuafolkken/kit#5066: the import graph's shared tests were handed on too, 612 of them for a change
	// `vitest related` walks to 126.
	it('hands vitest the branch change alone in place of the module, never the shared tests', async () => {
		split_into([UNTOUCHED_SOURCE], [SCOPE_TEST])

		await test_related.run_related_tests([])

		expect(vitest_arguments()).toEqual([
			'related',
			path.resolve(FIXED_SOURCE),
			path.resolve(BRANCH_TEST),
			'--run',
		])
	})

	it('runs no test rather than the whole suite when only a module it leaves out moved', async () => {
		moved_to({ changed: [], synced: [UNTOUCHED_SOURCE] })
		vi.mocked(changed_paths.read_changed_since).mockResolvedValue([])
		split_into([UNTOUCHED_SOURCE], [])

		await test_related.run_related_tests([])

		expect(mocked_run).not.toHaveBeenCalled()
	})

	it('still hands vitest the module where the split leaves nothing out', async () => {
		split_into([], [])

		await test_related.run_related_tests([])

		expect(vitest_arguments()).toContain(path.resolve(UNTOUCHED_SOURCE))
	})
})

// joshuafolkken/kit#4465: the run's ledger record tells the main sync's part of its input apart.
describe('test_related.run_related_tests — the ledger record', () => {
	it('records the moved files a main sync brought in apart from the change itself', async () => {
		const record_run = vi.spyOn(test_related_record, 'record_run').mockResolvedValue()

		moved_to({ changed: [FIXED_SOURCE], synced: [UNTOUCHED_SOURCE] })

		await test_related.run_related_tests([])

		expect(record_run.mock.calls[0]?.[0].synced).toEqual([UNTOUCHED_SOURCE])
	})

	it('records the change since the map that nothing moved apart from the change itself', async () => {
		const record_run = vi.spyOn(test_related_record, 'record_run').mockResolvedValue()

		vi.mocked(changed_paths.read_changed_since).mockResolvedValue([FIXED_SOURCE, UNTOUCHED_SOURCE])
		moved_to(changed_only(FIXED_SOURCE))

		await test_related.run_related_tests([])

		expect(record_run.mock.calls[0]?.[0]).toMatchObject({
			changed: [FIXED_SOURCE, UNTOUCHED_SOURCE],
			since_map: [UNTOUCHED_SOURCE],
		})
	})

	// joshuafolkken/kit#10077: a run narrowed since its green record vouches for that record's deferred
	// count too, so the run input says it narrowed; a whole-branch read does not.
	it.each([
		['narrowed since the green record', changed_only(FIXED_SOURCE), true],
		['read the whole branch', undefined, false],
	])('marks whether the run %s', async (_case, parts, expected) => {
		const record_run = vi.spyOn(test_related_record, 'record_run').mockResolvedValue()

		moved_to(parts)

		await test_related.run_related_tests([])

		expect(record_run.mock.calls[0]?.[0].since_green).toBe(expected)
	})
})
