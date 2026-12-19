import { PROJECT_ROOT } from '#scripts/init/init-paths'
import type { execaSync } from 'execa'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { security_updates } from './security-updates'

const gh_outcomes = vi.hoisted(() => vi.fn())

vi.mock('execa', async () => {
	const { gh_execa_fixture } = await import('#scripts/gh/git-gh-execa-fixture')

	return { execaSync: gh_execa_fixture.honoring_reject(gh_outcomes) }
})

const mocked_execa_sync = vi.mocked(gh_outcomes)

type ExecaSyncResult = ReturnType<typeof execaSync>

const REPO = 'joshuafolkken/app-kit'
const OK = 0
const NOT_FOUND = 1
const ENABLED_BODY = '{"enabled":true,"paused":false}'
const DISABLED_BODY = '{"enabled":false,"paused":false}'

function fake_result(exit_code: number, stdout: string): ExecaSyncResult {
	const result = { exitCode: exit_code, stdout }

	return result as unknown as ExecaSyncResult
}

function stub_gh(exit_code: number, stdout: string): void {
	mocked_execa_sync.mockReturnValue(fake_result(exit_code, stdout))
}

beforeEach(() => {
	// resetAllMocks, not restore/clear: neither of those clears a `mockReturnValue` set on the
	// `vi.fn()` inside the `vi.mock('execa')` factory, so a stub would leak into the next test.
	vi.resetAllMocks()
})

describe('read_security_updates', () => {
	it('queries the automated-security-fixes endpoint for the given repository', () => {
		stub_gh(OK, ENABLED_BODY)
		security_updates.read_security_updates(REPO)

		expect(mocked_execa_sync).toHaveBeenCalledWith(
			'gh',
			['api', `repos/${REPO}/automated-security-fixes`],
			expect.objectContaining({ cwd: PROJECT_ROOT }),
		)
	})

	it('never rejects on a failing gh call, so an unreadable setting cannot abort the caller', () => {
		stub_gh(NOT_FOUND, '')

		expect(security_updates.read_security_updates(REPO)).toBe('unreadable')
	})

	it('returns disabled when the repository reports the setting off', () => {
		stub_gh(OK, DISABLED_BODY)

		expect(security_updates.read_security_updates(REPO)).toBe('disabled')
	})
})

describe('read_security_updates robustness', () => {
	// execa reports a spawn failure (no `gh` on PATH) as `exitCode: undefined` with `stdout`
	// undefined too, so neither may be dereferenced.
	it('does not crash when gh is missing entirely', () => {
		mocked_execa_sync.mockReturnValue({})

		expect(security_updates.read_security_updates(REPO)).toBe('unreadable')
	})

	it('bounds the request so a silently dropping proxy cannot hang the command', () => {
		stub_gh(OK, ENABLED_BODY)
		security_updates.read_security_updates(REPO)

		expect(mocked_execa_sync).toHaveBeenCalledWith(
			'gh',
			['api', `repos/${REPO}/automated-security-fixes`],
			expect.objectContaining({ cwd: PROJECT_ROOT, timeout: security_updates.GH_TIMEOUT_MS }),
		)
	})

	it('treats an undefined exit code as unreadable rather than as success', () => {
		mocked_execa_sync.mockReturnValue({ stdout: ENABLED_BODY })

		expect(security_updates.read_security_updates(REPO)).toBe('unreadable')
	})
})
