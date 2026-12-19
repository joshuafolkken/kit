import { beforeEach, describe, expect, it, vi } from 'vitest'
import { repo_apply_cli } from './repo-apply-cli'
import type { DiffEntry } from './repo-diff-logic'

const mocks = vi.hoisted(() => ({
	repo: 'joshuafolkken/game-kit',
	report: vi.fn(),
}))

vi.mock('#scripts/gh/gh-spawn', () => ({
	gh_spawn: { get_repo_name_with_owner: (): string => mocks.repo },
}))

vi.mock('./repo-apply', () => ({
	repo_apply: { report_repo_settings_section: mocks.report },
}))

const FAILURE = 1
const IN_SYNC: DiffEntry = { area: 'repository', key: 'a', kind: 'in-sync', detail: 'true' }
const PLAN: DiffEntry = { area: 'repository', key: 'b', kind: 'plan', detail: 'plan' }
const ADD: DiffEntry = { area: 'ruleset', key: 'main: ruleset', kind: 'add', detail: 'missing' }
const UNREADABLE: DiffEntry = { area: 'repository', key: 'c', kind: 'unreadable', detail: '?' }

beforeEach(() => {
	vi.resetAllMocks()
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('repo_apply_cli.run', () => {
	// The writes land in a later phase: until then a write flag must not fall through to a read.
	it.each(repo_apply_cli.WRITE_FLAGS)('refuses %s without reading anything', (flag) => {
		expect(repo_apply_cli.run([flag])).toBe(FAILURE)
		expect(mocks.report).not.toHaveBeenCalled()
		expect(vi.mocked(console.error).mock.calls.flat().join('\n')).toContain('not yet implemented')
	})

	it('exits zero when nothing drifts, a plan-dependent item included', () => {
		mocks.report.mockReturnValue([IN_SYNC, PLAN])

		expect(repo_apply_cli.run([])).toBe(0)
		expect(mocks.report).toHaveBeenCalledWith(mocks.repo, expect.any(String))
	})

	it('exits non-zero on drift', () => {
		mocks.report.mockReturnValue([IN_SYNC, ADD])

		expect(repo_apply_cli.run([])).toBe(FAILURE)
	})

	// Unreadable is never taken as in sync.
	it('exits non-zero when anything is unreadable', () => {
		mocks.report.mockReturnValue([UNREADABLE])

		expect(repo_apply_cli.run([])).toBe(FAILURE)
	})
})
