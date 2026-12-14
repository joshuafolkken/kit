import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { LANE_SEAT_KEY, PORT_SEED_KEY } from '#ports'
import { changed_file_scope } from '#scripts/git/changed-file-scope'
import { fake_result } from '#tools/test/execa-result'
import { DIRECT_LAUNCH_FILE } from '#tools/test/local-bin-mock'
import { temporary_directory } from '#tools/test/temporary-directory'
import { execa } from 'execa'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { test_read_recording } from './test-read-recording'
import { test_unit_guard } from './test-unit-guard'
import { unit_run_record } from './unit-run-record'
import { unit_share_fixture } from './unit-share-fixture'
import { unit_worker_share } from './unit-worker-share'

vi.mock('execa', () => ({ execa: vi.fn() }))
vi.mock('#scripts/build/local-bin', async () => await import('#tools/test/local-bin-mock'))
vi.mock('#scripts/git/changed-file-scope', () => ({
	changed_file_scope: { repository_root_or_cwd: vi.fn() },
}))
// **Mocked because the real one writes this checkout's test-read map** on a green whole-suite run.
// What it records and when is `test-read-recording.test.ts`; here it hands the run its variables.
vi.mock('./test-read-recording', () => ({ test_read_recording: { with_read_recording: vi.fn() } }))
// Mocked for the reason `test-unit-guard.directory.test.ts` gives: the real one writes the unit log.
vi.mock('./vitest-failure-summary', () => ({ vitest_failure_summary: { report: vi.fn() } }))

const mocked_execa = vi.mocked(execa)
const mocked_recording = vi.mocked(test_read_recording.with_read_recording)
const ROOT = path.resolve('/repo')
const RECORDING = { JOSH_TEST_READS_ROOT: ROOT }

beforeEach(() => {
	vi.mocked(changed_file_scope.repository_root_or_cwd).mockResolvedValue(ROOT)
	mocked_recording.mockImplementation(async (_root, _arguments, run) => await run(RECORDING))
})

const UNIT_TEST_BASENAME = 'sample.test.ts'
const PACKAGE_JSON = 'package.json'
const COVERAGE_FLAG = '--coverage'
const UNIT_FILE = path.join('src', UNIT_TEST_BASENAME)
const OUTER_SEED = '7'
const OUTER_SEAT = '3'
const SPAWN_OPTIONS_POSITION = 2
const FREE_CORES = 3
const CALLER_WORKERS = '--maxWorkers=4'
const { WORKTREE_EXCLUDE_ARGUMENTS } = test_unit_guard

function is_record(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null
}

function last_spawn_options(): Record<string, unknown> {
	const { calls }: { calls: unknown } = mocked_execa.mock
	if (!Array.isArray(calls)) throw new TypeError('The execa mock did not record calls')

	const safe_calls = calls.map((call: unknown) => call)
	const last_call: unknown = safe_calls.at(-1)
	if (!Array.isArray(last_call)) throw new TypeError('The execa mock recorded no last call')

	const safe_call = last_call.map((entry: unknown) => entry)
	const options: unknown = safe_call.at(SPAWN_OPTIONS_POSITION)
	if (!is_record(options)) throw new Error('The execa call carried no options')

	return options
}

function expect_isolated_environment(options: Record<string, unknown>): void {
	const environment = options['env']
	if (!is_record(environment)) throw new Error('The execa environment was not an object')

	expect(options['extendEnv']).toBe(false)
	expect(environment[PORT_SEED_KEY]).toBeUndefined()
	expect(environment[LANE_SEAT_KEY]).toBeUndefined()
	expect(environment['PATH']).toBe(process.env['PATH'])
}

const ctx = { project_directory: '' }
const make_directory = temporary_directory()

const { stub_claim, stub_free, stub_share } = unit_share_fixture

beforeEach(() => {
	stub_share(undefined)
	stub_free(undefined)
	stub_claim(undefined)
	ctx.project_directory = make_directory('unit-guard-')
})

afterEach(() => {
	vi.unstubAllEnvs()
	vi.restoreAllMocks()
})

function add_vitest_package(): void {
	const package_directory = path.join(ctx.project_directory, 'node_modules', 'vitest')

	mkdirSync(package_directory, { recursive: true })
	writeFileSync(path.join(package_directory, PACKAGE_JSON), '{}')
}

function add_unit_file(relative_path: string): void {
	const file_path = path.join(ctx.project_directory, relative_path)

	mkdirSync(path.dirname(file_path), { recursive: true })
	writeFileSync(file_path, '')
}

describe('test_unit_guard.resolve_guard_action', () => {
	it('skips when the package is missing', () => {
		expect(test_unit_guard.resolve_guard_action(false, true)).toBe('skip-missing-package')
	})

	// joshuafolkken/kit#1224: vitest being installed is the project declaring that it runs unit
	// tests, so zero matching files there is a broken state rather than a young one.
	it('fails when vitest is installed but no unit tests exist', () => {
		expect(test_unit_guard.resolve_guard_action(true, false)).toBe('fail-no-tests')
	})

	it('runs when the package and unit tests are both present', () => {
		expect(test_unit_guard.resolve_guard_action(true, true)).toBe('run')
	})

	it('skips zero tests in a basic project even if vitest is installed', () => {
		expect(test_unit_guard.resolve_guard_action(true, false, true)).toBe('skip-no-tests')
	})
})

describe('test_unit_guard.is_skipping (#3136)', () => {
	it('skips a project without vitest, where no unit check can vouch for the tree', () => {
		expect(test_unit_guard.guard_action(ctx.project_directory)).toBe(
			test_unit_guard.resolve_guard_action(false, true),
		)
		expect(test_unit_guard.is_skipping(ctx.project_directory)).toBe(true)
	})

	it('does not skip a project whose unit suite runs', () => {
		add_vitest_package()
		add_unit_file(UNIT_FILE)

		expect(test_unit_guard.guard_action(ctx.project_directory)).toBe('run')
		expect(test_unit_guard.is_skipping(ctx.project_directory)).toBe(false)
	})

	it('does not skip a full project whose installed vitest found no test file', () => {
		add_vitest_package()

		expect(test_unit_guard.is_skipping(ctx.project_directory)).toBe(false)
	})
})

describe('test_unit_guard.is_vitest_installed', () => {
	it('returns false when vitest is absent', () => {
		expect(test_unit_guard.is_vitest_installed(ctx.project_directory)).toBe(false)
	})

	it('returns true when vitest is installed', () => {
		add_vitest_package()

		expect(test_unit_guard.is_vitest_installed(ctx.project_directory)).toBe(true)
	})
})

describe('test_unit_guard.has_unit_tests', () => {
	it('returns false when no *.test/*.spec files exist', () => {
		expect(test_unit_guard.has_unit_tests(ctx.project_directory)).toBe(false)
	})

	it('returns true when a *.test file exists under src/', () => {
		add_unit_file(UNIT_FILE)

		expect(test_unit_guard.has_unit_tests(ctx.project_directory)).toBe(true)
	})

	it('returns true when a *.spec file exists', () => {
		add_unit_file(path.join('src', 'sample.spec.ts'))

		expect(test_unit_guard.has_unit_tests(ctx.project_directory)).toBe(true)
	})

	it('ignores test files inside node_modules', () => {
		add_unit_file(path.join('node_modules', 'dep', UNIT_TEST_BASENAME))

		expect(test_unit_guard.has_unit_tests(ctx.project_directory)).toBe(false)
	})

	it('does not exclude directories whose name merely contains node_modules', () => {
		add_unit_file(path.join('src', 'node_modules_utils', UNIT_TEST_BASENAME))

		expect(test_unit_guard.has_unit_tests(ctx.project_directory)).toBe(true)
	})
})

describe('test_unit_guard.run_guarded_unit — the non-running paths', () => {
	it('skips and returns 0 when the package is missing', async () => {
		const info_spy = vi.spyOn(console, 'info').mockImplementation(() => undefined)

		const exit_code = await test_unit_guard.run_guarded_unit(ctx.project_directory, [])

		expect(exit_code).toBe(0)
		expect(mocked_execa).not.toHaveBeenCalled()
		expect(info_spy).toHaveBeenCalledWith(expect.stringContaining('not installed'))
		expect(info_spy).toHaveBeenCalledWith(expect.stringContaining(test_unit_guard.SKIP_MARKER))
	})

	// joshuafolkken/kit#1224: the merge gate reads only the exit code, so a unit check that ran
	// nothing must not hand it a zero. A young project has no vitest and takes the skip above.
	it('fails and returns a non-zero code when vitest is installed but no unit files exist', async () => {
		add_vitest_package()
		const error_spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)

		const exit_code = await test_unit_guard.run_guarded_unit(ctx.project_directory, [])

		expect(exit_code).not.toBe(0)
		expect(mocked_execa).not.toHaveBeenCalled()
		expect(error_spy).toHaveBeenCalledWith(expect.stringContaining('no *.{test,spec}'))
	})

	// The gate reads this word to know a passing step did not actually run (joshuafolkken/kit#967).
	// A failing step is already visible as a failure, so marking it would make the word ambiguous.
	it('keeps the skip marker off the failing path', async () => {
		add_vitest_package()
		const error_spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)

		await test_unit_guard.run_guarded_unit(ctx.project_directory, [])

		expect(error_spy).not.toHaveBeenCalledWith(expect.stringContaining(test_unit_guard.SKIP_MARKER))
	})
})

describe('basic project without unit tests', () => {
	it('reports a skipped check even if vitest is installed', async () => {
		add_vitest_package()
		writeFileSync(path.join(ctx.project_directory, PACKAGE_JSON), '{"josh":{"profile":"static"}}')
		const info_spy = vi.spyOn(console, 'info').mockImplementation(() => undefined)

		expect(await test_unit_guard.run_guarded_unit(ctx.project_directory, [])).toBe(0)
		expect(info_spy).toHaveBeenCalledWith(expect.stringContaining('no unit test files'))
		expect(info_spy).toHaveBeenCalledWith(expect.stringContaining(test_unit_guard.SKIP_MARKER))
		expect(mocked_execa).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#1257: `josh test:related` prints what it narrowed by, and printing it before
// this guard has decided there will be a run would announce a run that never happens.
describe('test_unit_guard.run_guarded_vitest — the announcement', () => {
	const ANNOUNCEMENT = 'narrowed to 2 files'
	const RELATED_LABEL = 'test:related'

	it('is withheld when the guard skips', async () => {
		const write_spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

		vi.spyOn(console, 'info').mockImplementation(() => undefined)

		await test_unit_guard.run_guarded_vitest(
			ctx.project_directory,
			['run'],
			RELATED_LABEL,
			ANNOUNCEMENT,
		)

		expect(write_spy).not.toHaveBeenCalled()
	})

	it('is printed when vitest is about to run', async () => {
		add_vitest_package()
		add_unit_file(UNIT_FILE)
		mocked_execa.mockResolvedValue(fake_result(0))
		const write_spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

		await test_unit_guard.run_guarded_vitest(
			ctx.project_directory,
			['run'],
			RELATED_LABEL,
			ANNOUNCEMENT,
		)

		expect(write_spy).toHaveBeenCalledWith(`${ANNOUNCEMENT}\n`)
	})
})

describe('test_unit_guard.run_guarded_unit — run path', () => {
	beforeEach(() => {
		add_vitest_package()
		add_unit_file(UNIT_FILE)
	})

	it('runs vitest and returns its exit code when both are present', async () => {
		mocked_execa.mockResolvedValue(fake_result(0))

		const exit_code = await test_unit_guard.run_guarded_unit(ctx.project_directory, [COVERAGE_FLAG])

		expect(exit_code).toBe(0)
		expect(mocked_execa).toHaveBeenCalledWith(
			DIRECT_LAUNCH_FILE,
			['exec', 'vitest', 'run', COVERAGE_FLAG, ...WORKTREE_EXCLUDE_ARGUMENTS],
			expect.objectContaining({ extendEnv: false, reject: false }),
		)
	})

	it('returns the fallback exit code when vitest reports no exit code', async () => {
		mocked_execa.mockResolvedValue(fake_result(undefined))

		const exit_code = await test_unit_guard.run_guarded_unit(ctx.project_directory, [])

		expect(exit_code).toBe(1)
	})

	// The pre-push hook is why this lives here rather than only in `josh gate`: it passed no cap at
	// all, so vitest opened one worker per core in every lane at once (joshuafolkken/kit#1515).
	it('narrows the worker pool when other unit runs share the machine', async () => {
		stub_share(2)
		mocked_execa.mockResolvedValue(fake_result(0))

		await test_unit_guard.run_guarded_unit(ctx.project_directory, [])

		expect(mocked_execa).toHaveBeenCalledWith(
			DIRECT_LAUNCH_FILE,
			['exec', 'vitest', 'run', '--maxWorkers=2', ...WORKTREE_EXCLUDE_ARGUMENTS],
			expect.objectContaining({ reject: false }),
		)
	})
})

describe('test_unit_guard.run_guarded_unit — the free cores', () => {
	beforeEach(() => {
		add_vitest_package()
		add_unit_file(UNIT_FILE)
	})

	// joshuafolkken/kit#3945: the share is bounded by the cores free of load outside the ledger.
	// joshuafolkken/kit#6682: and the live lanes, read rather than assumed.
	// joshuafolkken/kit#9109: the free cores are their own sizing stage, so the record can name them.
	it('hands the live lanes to the share and the free cores to the sizing stages', async () => {
		const lanes = 3
		const sizing = vi.spyOn(unit_run_record, 'bounded_sizing')

		vi.spyOn(unit_worker_share, 'live_lane_count').mockReturnValue(lanes)
		stub_free(FREE_CORES)
		mocked_execa.mockResolvedValue(fake_result(0))

		await test_unit_guard.run_guarded_unit(ctx.project_directory, [])

		expect(vi.mocked(unit_worker_share.current_share).mock.lastCall?.[2]).toBeUndefined()
		expect(vi.mocked(unit_worker_share.current_share).mock.lastCall?.[3]).toBe(lanes)
		expect(sizing.mock.lastCall?.[0].free.cores).toBe(FREE_CORES)
	})

	// A typed count wins whatever the machine says, so the sample window is not waited out for it.
	it('neither reads the machine nor overrides a caller-supplied --maxWorkers', async () => {
		const read = stub_free(FREE_CORES)

		stub_share(FREE_CORES)
		mocked_execa.mockResolvedValue(fake_result(0))

		await test_unit_guard.run_guarded_unit(ctx.project_directory, [CALLER_WORKERS])

		expect(read).not.toHaveBeenCalled()
		expect(mocked_execa).toHaveBeenCalledWith(
			DIRECT_LAUNCH_FILE,
			['exec', 'vitest', 'run', CALLER_WORKERS, ...WORKTREE_EXCLUDE_ARGUMENTS],
			expect.objectContaining({ reject: false }),
		)
	})
})

describe('test_unit_guard.isolated_unit_environment', () => {
	it('removes the checkout port allocation and keeps unrelated values', () => {
		vi.stubEnv(PORT_SEED_KEY, OUTER_SEED)
		vi.stubEnv(LANE_SEAT_KEY, OUTER_SEAT)
		const environment = test_unit_guard.isolated_unit_environment()

		expect(environment[PORT_SEED_KEY]).toBeUndefined()
		expect(environment[LANE_SEAT_KEY]).toBeUndefined()
		expect(environment['PATH']).toBe(process.env['PATH'])
	})
})

describe('test_unit_guard.run_guarded_unit — spawn environment', () => {
	beforeEach(() => {
		add_vitest_package()
		add_unit_file(UNIT_FILE)
	})

	it('passes the isolated environment to Vitest', async () => {
		vi.stubEnv(PORT_SEED_KEY, OUTER_SEED)
		vi.stubEnv(LANE_SEAT_KEY, OUTER_SEAT)
		mocked_execa.mockResolvedValue(fake_result(0))

		await test_unit_guard.run_guarded_unit(ctx.project_directory, [])
		expect_isolated_environment(last_spawn_options())
	})

	// joshuafolkken/kit#4065: the recorder decides from the arguments vitest is actually given.
	it('hands the recorder the full vitest arguments and Vitest the recording variables', async () => {
		mocked_execa.mockResolvedValue(fake_result(0))

		await test_unit_guard.run_guarded_unit(ctx.project_directory, [CALLER_WORKERS])

		expect(mocked_recording.mock.calls.at(-1)?.slice(0, 2)).toEqual([ROOT, ['run', CALLER_WORKERS]])
		expect(last_spawn_options()['env']).toMatchObject(RECORDING)
	})
})
