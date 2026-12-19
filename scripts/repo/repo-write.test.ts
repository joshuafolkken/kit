import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RepoState } from './repo-apply'
import { repo_definition, type SettingDefinition } from './repo-definition'
import type { DiffEntry } from './repo-diff-logic'
import { repo_write } from './repo-write'

const mocks = vi.hoisted(() => ({
	read_state: vi.fn(),
	inspect: vi.fn(),
	repo: vi.fn<() => string | undefined>(),
}))

vi.mock('#scripts/gh/gh-spawn', () => ({
	gh_spawn: { get_repo_name_with_owner: mocks.repo },
}))

vi.mock('#scripts/gh/git-gh-exec', () => ({
	git_gh_exec: { exec_gh_api_sync: vi.fn() },
}))

vi.mock('./repo-apply', () => ({
	repo_apply: { read_state: mocks.read_state, inspect: mocks.inspect },
}))

const REPO = 'joshuafolkken/game-kit'
const ROOT = '/repo'
const FAILURE = 1
const UNPROCESSABLE = 422
const SERVER_ERROR = 500
const HAS_ISSUES = 'has_issues'
const AUTO_MERGE = 'allow_auto_merge'

function setting(key: string): SettingDefinition {
	const found = repo_definition.SETTINGS.find((definition) => definition.key === key)
	if (found === undefined) throw new Error(`${key} is defined`)

	return found
}

function entry(key: string, kind: DiffEntry['kind']): DiffEntry {
	return { area: 'repository', key, kind, detail: '' }
}

// `has_issues` is open on every plan, `allow_auto_merge` needs a public repository or a paid plan.
function state(entries: Array<DiffEntry>): RepoState {
	return {
		settings: [setting(HAS_ISSUES), setting(AUTO_MERGE)],
		rulesets: [],
		snapshot: { visibility: 'public', default_branch: 'main', values: new Map(), rulesets: [] },
		entries,
	}
}

function http_error(status: number): Error {
	return Object.assign(new Error(`HTTP ${String(status)}`), { gh_failure: { status } })
}

function sent_bodies(): Array<unknown> {
	return vi.mocked(git_gh_exec.exec_gh_api_sync).mock.calls.map(([options]) => options.body)
}

const DRIFT = [entry(HAS_ISSUES, 'turn-on'), entry(AUTO_MERGE, 'turn-on')]
const IN_SYNC = [entry(HAS_ISSUES, 'in-sync'), entry(AUTO_MERGE, 'in-sync')]

beforeEach(() => {
	vi.resetAllMocks()
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
})

describe('repo_write.apply', () => {
	// The second run: nothing to send, nothing to read back.
	it('sends and reads back nothing for a repository in sync', () => {
		mocks.read_state.mockReturnValue(state(IN_SYNC))

		expect(repo_write.apply(REPO, ROOT, 'additive')).toBe(0)
		expect(git_gh_exec.exec_gh_api_sync).not.toHaveBeenCalled()
		expect(mocks.inspect).not.toHaveBeenCalled()
	})

	it('sends the repository fields in one PATCH and reads everything back', () => {
		mocks.read_state.mockReturnValue(state(DRIFT))
		mocks.inspect.mockReturnValue(IN_SYNC)

		expect(repo_write.apply(REPO, ROOT, 'additive')).toBe(0)
		expect(git_gh_exec.exec_gh_api_sync).toHaveBeenCalledWith(
			expect.objectContaining({ path: `repos/${REPO}`, method: 'PATCH' }),
		)
		expect(mocks.inspect).toHaveBeenCalledWith(REPO, ROOT)
	})

	// The plan refuses the plan-dependent field's own PATCH; the open field still lands.
	it('sends the open field apart from the plan-dependent one the plan refuses', () => {
		mocks.read_state.mockReturnValue(state(DRIFT))
		mocks.inspect.mockReturnValue([entry(HAS_ISSUES, 'in-sync'), entry(AUTO_MERGE, 'plan')])
		vi.mocked(git_gh_exec.exec_gh_api_sync).mockImplementation((options) => {
			if (options.body?.includes(AUTO_MERGE) === true) throw http_error(UNPROCESSABLE)

			return ''
		})

		expect(repo_write.apply(REPO, ROOT, 'additive')).toBe(0)
		expect(sent_bodies()).toStrictEqual([
			JSON.stringify({ [HAS_ISSUES]: true }),
			JSON.stringify({ [AUTO_MERGE]: true }),
		])
	})
})

describe('repo_write.apply — failures', () => {
	it('exits non-zero on a server error', () => {
		mocks.read_state.mockReturnValue(state(DRIFT))
		mocks.inspect.mockReturnValue(DRIFT)
		vi.mocked(git_gh_exec.exec_gh_api_sync).mockImplementation(() => {
			throw http_error(SERVER_ERROR)
		})

		expect(repo_write.apply(REPO, ROOT, 'additive')).toBe(FAILURE)
	})

	it('exits non-zero when the read-back is unreadable', () => {
		mocks.read_state.mockReturnValue(state(DRIFT))
		mocks.inspect.mockReturnValue([entry(HAS_ISSUES, 'unreadable')])

		expect(repo_write.apply(REPO, ROOT, 'additive')).toBe(FAILURE)
	})
})

describe('repo_write.apply_here', () => {
	it('applies to the repository gh resolves here', () => {
		mocks.repo.mockReturnValue(REPO)
		mocks.read_state.mockReturnValue(state(IN_SYNC))

		expect(repo_write.apply_here(ROOT, 'additive')).toBe(0)
		expect(mocks.read_state).toHaveBeenCalledWith(REPO, ROOT)
	})

	it('writes nothing and exits non-zero when the repository cannot be resolved', () => {
		mocks.repo.mockReturnValue(undefined)
		vi.spyOn(console, 'error').mockImplementation(() => undefined)

		expect(repo_write.apply_here(ROOT, 'additive')).toBe(FAILURE)
		expect(mocks.read_state).not.toHaveBeenCalled()
		expect(vi.mocked(console.error).mock.calls.flat().join('\n')).toContain('could not be resolved')
	})
})
