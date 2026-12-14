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

describe('propagate_steps.create_step_runner — a step that yields no exit code', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('names a timeout when the step timed out', () => {
		const result = run_verify_reporting({ exitCode: undefined, timedOut: true })

		expect(result.is_ok).toBe(false)
		expect(result.detail).toBe('exit timed out')
	})

	it('says the spawn failed when execa gives no message of its own', () => {
		const result = run_verify_reporting({ exitCode: undefined, timedOut: false })

		expect(result.detail).toBe('spawn failed')
	})
})
