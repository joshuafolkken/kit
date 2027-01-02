import { project_checks } from '#scripts/gate/project-checks'
import { ESLINT_CACHE_FILE } from '#scripts/josh/josh-command-types'
import { lane_cache_run } from '#scripts/lane/lane-cache-run'
import { fake_result } from '#tools/test/execa-result'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('execa', () => ({ execa: vi.fn() }))
vi.mock('#scripts/build/local-bin', async () => await import('#tools/test/local-bin-mock'))
vi.mock('#scripts/lane/lane-cache-run', () => ({
	lane_cache_run: {
		run: vi.fn(async (_cache_file: string, work: () => Promise<unknown>) => await work()),
	},
}))
vi.mock('./eslint-cache-dependencies', () => ({
	eslint_cache_dependencies: {
		guard_counted: vi.fn(async (_cache_file: string, work: () => Promise<unknown>) => ({
			result: await work(),
		})),
	},
}))
// The ESLint route; Oxlint's is `lint-parallel.oxlint.test.ts`.
vi.mock('./linter-choice', () => ({
	linter_choice: {
		core_weight: () => 1,
		linter_of: () => 'eslint',
		memory_mb: () => 1,
		uses_oxlint: () => false,
	},
}))
vi.mock('./import-cycles', () => ({ import_cycles: { run: vi.fn() } }))

const { import_cycles } = await import('./import-cycles')
const mocked_cycles = vi.mocked(import_cycles.run)
const { ESLINT_ARGS, lint_parallel, PRETTIER_ARGS } = await import('./lint-parallel')
const execa_module = await import('execa')
const mocked_execa = vi.mocked(execa_module.execa)
const mocked_cache_run = vi.mocked(lane_cache_run.run)

const CLEAN_CYCLES = {
	output: 'josh import-cycles: no import cycle\n',
	exit_code: 0,
	elapsed_ms: 0,
}
const FOUND_CYCLE = {
	output: 'josh import-cycles: 1 import cycle(s)\n',
	exit_code: 1,
	elapsed_ms: 0,
}

function mock_exit_codes(prettier_code: number, eslint_code: number): void {
	mocked_execa
		.mockResolvedValueOnce(fake_result(prettier_code))
		.mockResolvedValueOnce(fake_result(eslint_code))
}

beforeEach(() => {
	vi.restoreAllMocks()
	mocked_cycles.mockReset().mockResolvedValue(CLEAN_CYCLES)
})

describe('josh lint — the linters', () => {
	it('runs prettier and eslint over the whole tree on the gate cache', async () => {
		mock_exit_codes(0, 0)

		expect(await lint_parallel.run_lint_command([])).toBe(0)
		expect(mocked_execa.mock.calls[0]?.[1]).toEqual(PRETTIER_ARGS)
		expect(mocked_execa.mock.calls[1]?.[1]).toEqual(ESLINT_ARGS)
		expect(mocked_cache_run).toHaveBeenCalledWith(ESLINT_CACHE_FILE, expect.any(Function))
	})

	it('hands prettier the targets the project formats (josh.format)', async () => {
		vi.spyOn(project_checks, 'prettier_targets').mockReturnValue([project_checks.WEB_FILES])
		mock_exit_codes(0, 0)
		await lint_parallel.run_lint_command([])
		expect(mocked_execa.mock.calls[0]?.[1]).toContain(project_checks.WEB_FILES)
	})
})

// joshuafolkken/kit#8887: the import cycles are read once per run, beside the linters, and a cycle
// fails the run however the linters did.
describe('josh lint — the whole-tree import cycle check', () => {
	it('checks the cycles once and prints them', async () => {
		mock_exit_codes(0, 0)
		const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

		expect(await lint_parallel.run_lint_command([])).toBe(0)
		expect(mocked_cycles).toHaveBeenCalledExactlyOnceWith(process.cwd())
		expect(stdout).toHaveBeenCalledWith(CLEAN_CYCLES.output)
	})

	it('fails a run whose linters pass when a cycle is found', async () => {
		mock_exit_codes(0, 0)
		mocked_cycles.mockResolvedValue(FOUND_CYCLE)
		const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

		expect(await lint_parallel.run_lint_command([])).toBe(1)
		expect(stdout).toHaveBeenCalledWith(FOUND_CYCLE.output)
	})

	// `josh lint:related` hands its linters' exit code in, since its green stands in for the gate's lint.
	it('fails a green lint handed in when a cycle is found', async () => {
		mocked_cycles.mockResolvedValue(FOUND_CYCLE)
		vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

		expect(await lint_parallel.with_import_cycles(Promise.resolve(0))).toBe(1)
		expect(mocked_cycles).toHaveBeenCalledExactlyOnceWith(process.cwd())
	})
})
