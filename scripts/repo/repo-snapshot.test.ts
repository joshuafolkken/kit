import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { repo_definition } from './repo-definition'
import { repo_snapshot } from './repo-snapshot'

vi.mock('#scripts/gh/git-gh-exec', () => ({ git_gh_exec: { exec_gh_api_sync: vi.fn() } }))

const REPO = 'someone/sample'

beforeEach(() => {
	vi.resetAllMocks()
	vi.mocked(git_gh_exec.exec_gh_api_sync).mockImplementation(() => {
		throw new Error('offline')
	})
})

describe('repo_snapshot.endpoint_path', () => {
	it('sends the GraphQL endpoint to the API root and the rest under the repository', () => {
		expect(repo_snapshot.endpoint_path(REPO, repo_definition.GRAPHQL_ENDPOINT)).toBe('graphql')
		expect(repo_snapshot.endpoint_path(REPO, '')).toBe(`repos/${REPO}`)
		expect(repo_snapshot.endpoint_path(REPO, 'rulesets')).toBe(`repos/${REPO}/rulesets`)
	})
})

describe('repo_snapshot.read_snapshot', () => {
	// The reads run one after another; the wait is marked on stderr, leaving stdout to the report.
	it('marks the wait on stderr before the reads', () => {
		const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true)

		const snapshot = repo_snapshot.read_snapshot(REPO, repo_definition.SETTINGS)

		expect(write).toHaveBeenCalledWith(`Reading the repository settings of ${REPO} …\n`)
		expect(snapshot.rulesets).toBeUndefined()
	})

	it('reads nothing and prints nothing for a repository that could not be resolved', () => {
		const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true)

		repo_snapshot.read_snapshot(undefined, repo_definition.SETTINGS)

		expect(write).not.toHaveBeenCalled()
		expect(git_gh_exec.exec_gh_api_sync).not.toHaveBeenCalled()
	})
})
