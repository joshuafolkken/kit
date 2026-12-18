import { existsSync, readFileSync } from 'node:fs'
import { execaSync } from 'execa'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { propagate_git } from './propagate-git'
import { propagate_run, type StepResult } from './propagate-run'
import { propagate_steps } from './propagate-steps'
import type { PropagateTarget } from './propagate-targets'

// Every spawn of the step runner is replaced, so a step's outcome is exactly what execa is made to
// report: a timeout, or a spawn that failed with no message of its own.
vi.mock('execa', async (import_original) => ({
	...(await import_original<Record<string, unknown>>()),
	execaSync: vi.fn(),
}))

// The issue the pull-request step names is opened through gh, replaced here as well.
vi.mock('#scripts/gh/git-gh-exec', async (import_original) => ({
	...(await import_original<Record<string, unknown>>()),
	git_gh_exec: {
		exec_gh_api: vi.fn(),
		exec_gh_api_sync: vi.fn(() => 'https://github.com/joshuafolkken/app-kit/issues/42'),
	},
}))

const mocked_execa_sync = vi.mocked(execaSync)

const TARGET: PropagateTarget = {
	repo: 'joshuafolkken/app-kit',
	path: '/nonexistent-propagate-consumer',
	state: 'ready',
}

const PLAN = {
	releases: [{ package_name: '@joshuafolkken/kit', version: '1.111.0', bin_name: 'josh' }],
	origin: propagate_steps.PROPAGATE_ORIGIN,
}

function run_verify_reporting(spawned: Record<string, unknown>): StepResult {
	mocked_execa_sync.mockReturnValue(spawned as never)
	vi.spyOn(propagate_git, 'is_clean').mockReturnValue(true)

	return propagate_steps.create_step_runner(PLAN)(TARGET, propagate_run.STEP_VERIFY)
}

function run_upgrade_reporting(spawned: Record<string, unknown>): StepResult {
	mocked_execa_sync.mockReset()
	mocked_execa_sync.mockReturnValue(spawned as never)
	vi.spyOn(propagate_git, 'is_clean').mockReturnValue(false)

	return propagate_steps.create_step_runner(PLAN)(TARGET, propagate_run.STEP_UPGRADE)
}

const BODY_FILE_FLAG = '--body-file'

interface PullRequestSpawn {
	argv: ReadonlyArray<string>
	body_file: string
	body: string
}

// The body file is read while `josh git` would run, since the step removes it once the spawn ends.
function spawn_pull_request(): PullRequestSpawn {
	const seen: PullRequestSpawn = { argv: [], body_file: '', body: '' }

	mocked_execa_sync.mockImplementation(((_file: string, argv: ReadonlyArray<string>) => {
		seen.argv = argv
		seen.body_file = argv[argv.indexOf(BODY_FILE_FLAG) + 1] ?? ''
		seen.body = readFileSync(seen.body_file, 'utf8')

		return { exitCode: 0, stdout: '', stderr: '' }
	}) as never)
	vi.spyOn(propagate_git, 'is_clean').mockReturnValue(false)
	const runner = propagate_steps.create_step_runner(PLAN)

	runner(TARGET, propagate_run.STEP_ISSUE)
	runner(TARGET, propagate_run.STEP_PR)

	return seen
}

// `josh followup` refuses a pull request touching `package.json` without a live-evidence section.
describe('propagate_steps.create_step_runner — the pull request body', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('hands josh git the evidence body through --body-file', () => {
		const { argv, body } = spawn_pull_request()

		expect(argv.slice(0, 3)).toEqual(['josh', 'git', '-y'])
		expect(argv).toContain(BODY_FILE_FLAG)
		expect(body).toBe(propagate_steps.evidence_body())
	})

	it('removes the body file once josh git has run', () => {
		const { body_file } = spawn_pull_request()

		expect(existsSync(body_file)).toBe(false)
	})
})

describe('propagate_steps.create_step_runner — a step that yields no exit code', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('names a timeout when the step timed out', () => {
		const result = run_verify_reporting({ exitCode: undefined, timedOut: true })

		expect(result.is_ok).toBe(false)
		expect(result.detail).toBe('exit timed out')
	})

	it('names the upgrade command that timed out', () => {
		const result = run_upgrade_reporting({ exitCode: undefined, timedOut: true })

		expect(result.is_ok).toBe(false)
		expect(result.detail).toMatch(/^@joshuafolkken\/kit: .+: exit timed out$/u)
	})

	it('names the upgrade command that exited non-zero', () => {
		const result = run_upgrade_reporting({ exitCode: 1 })

		expect(result.detail).toMatch(/^@joshuafolkken\/kit: .+: exit 1$/u)
	})

	it('closes stdin of the upgrade command so a prompt cannot wait out the timeout', () => {
		let seen_options: unknown

		mocked_execa_sync.mockImplementation(((_file: string, _argv: unknown, options: unknown) => {
			seen_options = options

			return { exitCode: 0 }
		}) as never)
		vi.spyOn(propagate_git, 'is_clean').mockReturnValue(false)

		propagate_steps.create_step_runner(PLAN)(TARGET, propagate_run.STEP_UPGRADE)

		expect(seen_options).toMatchObject({ stdio: ['ignore', 'inherit', 'inherit'] })
	})

	it('says the spawn failed when execa gives no message of its own', () => {
		const result = run_verify_reporting({ exitCode: undefined, timedOut: false })

		expect(result.detail).toBe('spawn failed')
	})
})
