import { beforeEach, describe, expect, it, vi } from 'vitest'
import { repo_apply_cli } from './repo-apply-cli'
import type { DiffEntry } from './repo-diff-logic'

const mocks = vi.hoisted(() => ({
	repo: { value: undefined as string | undefined },
	report: vi.fn(),
	apply: vi.fn(),
}))

vi.mock('#scripts/gh/gh-spawn', () => ({
	gh_spawn: { get_repo_name_with_owner: (): string | undefined => mocks.repo.value },
}))

vi.mock('./repo-apply', () => ({
	repo_apply: { report_repo_settings_section: mocks.report },
}))

vi.mock('./repo-write', () => ({
	repo_write: { apply: mocks.apply },
}))

const FAILURE = 1
const REPO = 'joshuafolkken/game-kit'
const IN_SYNC: DiffEntry = { area: 'repository', key: 'a', kind: 'in-sync', detail: 'true' }
const PLAN: DiffEntry = { area: 'repository', key: 'b', kind: 'plan', detail: 'plan' }
const ADD: DiffEntry = { area: 'ruleset', key: 'main: ruleset', kind: 'add', detail: 'missing' }
const UNREADABLE: DiffEntry = { area: 'repository', key: 'c', kind: 'unreadable', detail: '?' }

beforeEach(() => {
	vi.resetAllMocks()
	mocks.repo.value = REPO
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('repo_apply_cli.run — the diff', () => {
	it('exits zero when nothing drifts, a plan-dependent item included', () => {
		mocks.report.mockReturnValue([IN_SYNC, PLAN])

		expect(repo_apply_cli.run([])).toBe(0)
		expect(mocks.report).toHaveBeenCalledWith(REPO, expect.any(String), 'additive')
		expect(mocks.apply).not.toHaveBeenCalled()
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

	// `--enforce` alone is the enforce-mode diff: it reads, never writes.
	it('prints the enforce-mode diff for --enforce without --apply', () => {
		mocks.report.mockReturnValue([IN_SYNC])

		expect(repo_apply_cli.run(['--enforce'])).toBe(0)
		expect(mocks.report).toHaveBeenCalledWith(REPO, expect.any(String), 'enforce')
		expect(mocks.apply).not.toHaveBeenCalled()
	})
})

describe('repo_apply_cli.run — the writes', () => {
	it.each([
		[['--apply'], 'additive'],
		[['--enforce', '--apply'], 'enforce'],
		[['--apply', '--enforce'], 'enforce'],
	])('%j writes in %s mode and passes its exit code on', (argv, mode) => {
		mocks.apply.mockReturnValue(FAILURE)

		expect(repo_apply_cli.run(argv)).toBe(FAILURE)
		expect(mocks.apply).toHaveBeenCalledWith(REPO, expect.any(String), mode)
		expect(mocks.report).not.toHaveBeenCalled()
	})

	it('refuses to write when the repository cannot be resolved', () => {
		mocks.repo.value = undefined

		expect(repo_apply_cli.run(['--apply'])).toBe(FAILURE)
		expect(mocks.apply).not.toHaveBeenCalled()
		expect(vi.mocked(console.error).mock.calls.flat().join('\n')).toContain('could not be resolved')
	})
})
