import path from 'node:path'
import { changed_paths } from '#scripts/git/changed-paths'
import { git_command } from '#scripts/git/git-command'
import { ESLINT_CACHE_FILE } from '#scripts/josh/josh-command-types'
import { lane_cache_run } from '#scripts/lane/lane-cache-run'
import { fake_result } from '#tools/test/execa-result'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eslint_cache_dependencies } from './eslint-cache-dependencies'
import { eslint_daemon } from './eslint-daemon'
import { eslint_reuse } from './eslint-reuse'
import { lint_cache_fact } from './lint-cache-fact'
import { lint_parallel } from './lint-parallel'
import { lint_shard } from './lint-shard'
import { linter_choice } from './linter-choice'

// The lint commands of a project with an Oxlint configuration. ESLint's own route is
// `lint-parallel.test.ts` and `lint-parallel.changed.test.ts`.

vi.mock('execa', () => ({ execa: vi.fn() }))
vi.mock('#scripts/build/local-bin', async () => await import('#tools/test/local-bin-mock'))
vi.mock('#scripts/git/git-command', () => ({ git_command: { repository_root: vi.fn() } }))
vi.mock('#scripts/git/changed-paths', () => ({ changed_paths: { read_changed_paths: vi.fn() } }))
vi.mock('./import-cycles', () => ({
	import_cycles: { run: vi.fn(async () => ({ output: '', exit_code: 0, elapsed_ms: 0 })) },
}))

const execa_module = await import('execa')
const mocked_execa = vi.mocked(execa_module.execa)

const ROOT = process.cwd()
const CHANGED = path.join('scripts', 'lint', 'lint-parallel.ts')
const CHANGED_ARGUMENTS = ['--changed']
const FINDING = 'scripts/a.ts:1:1: planted [Error/no-debugger]'
const TIMING_LINE = /^lint timing — prettier \d+\.\d s · oxlint \d+\.\d s\n$/u

function spawned(): ReadonlyArray<ReadonlyArray<string>> {
	return mocked_execa.mock.calls.map((call) => (Array.isArray(call[1]) ? call[1] : []))
}

function written_output(): string {
	return vi
		.mocked(process.stdout.write)
		.mock.calls.map((call) => String(call[0]))
		.join('')
}

beforeEach(() => {
	mocked_execa.mockReset().mockResolvedValue(fake_result(0))
	vi.spyOn(linter_choice, 'uses_oxlint').mockReturnValue(true)
	vi.spyOn(linter_choice, 'linter_of').mockReturnValue('oxlint')
	vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
	vi.stubEnv('CI', '')
	vi.mocked(git_command.repository_root).mockResolvedValue(ROOT)
	vi.mocked(changed_paths.read_changed_paths).mockResolvedValue([CHANGED])
})

afterEach(() => {
	vi.unstubAllEnvs()
	vi.restoreAllMocks()
})

describe('josh lint under Oxlint', () => {
	it('runs prettier and oxlint over the whole tree, and eslint not at all', async () => {
		await expect(lint_parallel.run_lint_command([])).resolves.toBe(0)

		expect(spawned()).toHaveLength(2)
		expect(spawned()[1]).toEqual(linter_choice.oxlint_arguments(['.']))
	})

	it('fails on what oxlint reports, and prints it', async () => {
		mocked_execa
			.mockResolvedValueOnce(fake_result(0))
			.mockResolvedValueOnce(fake_result(1, FINDING))

		await expect(lint_parallel.run_lint_command([])).resolves.toBe(1)
		expect(written_output()).toContain(FINDING)
	})

	it('hands oxlint the targets of a shard', async () => {
		await lint_parallel.run_lint_command(['--shard=1'])

		expect(spawned()[1]).toEqual(
			expect.arrayContaining(['oxlint', ...lint_shard.FIRST_SHARD_DIRECTORIES]),
		)
	})
})

describe('josh lint --changed under Oxlint', () => {
	it('hands oxlint the changed file, with no untyped pass after it', async () => {
		await expect(lint_parallel.run_lint_command(CHANGED_ARGUMENTS)).resolves.toBe(0)

		expect(spawned()).toHaveLength(2)
		expect(spawned()[1]).toEqual(linter_choice.oxlint_arguments([path.join(ROOT, CHANGED)]))
	})

	it('names oxlint in the timing line, which the gate does not read as a cold run', async () => {
		await lint_parallel.run_lint_command(CHANGED_ARGUMENTS)

		expect(process.stdout.write).toHaveBeenCalledWith(expect.stringMatching(TIMING_LINE))
		expect(lint_cache_fact.is_cold(written_output())).toBe(false)
	})
})

describe('the ESLint machinery under Oxlint', () => {
	it('uses no shared cache, dependency guard, daemon or record reuse', async () => {
		const bypassed = [
			vi.spyOn(lane_cache_run, 'run'),
			vi.spyOn(eslint_cache_dependencies, 'guard_counted'),
			vi.spyOn(eslint_daemon, 'run_or_cold'),
			vi.spyOn(eslint_reuse, 'reusing'),
		]
		const args = linter_choice.oxlint_arguments([CHANGED])

		await lint_parallel.run_lint_checks(['exec', 'prettier'], args, ESLINT_CACHE_FILE, {
			warm_daemon: true,
		})
		for (const call of bypassed) expect(call).not.toHaveBeenCalled()
	})
})
