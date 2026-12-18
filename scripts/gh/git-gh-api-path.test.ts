import { describe, expect, it } from 'vitest'
import { git_gh_api_path } from './git-gh-api-path'

const REPO = 'joshuafolkken/kit'
const CURRENT_REPO_PATH = 'repos/{owner}/{repo}'

describe('repo_api_path', () => {
	// `gh api` expands the placeholders from the current repository, so the unqualified form needs no
	// lookup — which is what keeps the repository-name read itself from needing a repository name.
	it('leaves the repository for gh to expand when none is named', () => {
		expect(git_gh_api_path.repo_api_path()).toBe(CURRENT_REPO_PATH)
	})

	it('names another repository when one is given', () => {
		expect(git_gh_api_path.repo_api_path(REPO)).toBe(`repos/${REPO}`)
	})
})

describe('branch_activity_api_path', () => {
	it('reads the newest activity of one branch, its full ref encoded', () => {
		expect(git_gh_api_path.branch_activity_api_path('9901-lane')).toBe(
			`${CURRENT_REPO_PATH}/activity?ref=${encodeURIComponent('refs/heads/9901-lane')}&per_page=1`,
		)
	})
})

describe('issues_api_path', () => {
	it('builds the issue collection under the current repository', () => {
		expect(git_gh_api_path.issues_api_path()).toBe(`${CURRENT_REPO_PATH}/issues`)
	})

	it('builds the issue collection under another repository', () => {
		expect(git_gh_api_path.issues_api_path(REPO)).toBe(`repos/${REPO}/issues`)
	})
})

describe('issue_api_path', () => {
	it('builds an issue path under the current repository', () => {
		expect(git_gh_api_path.issue_api_path('1')).toBe(`${CURRENT_REPO_PATH}/issues/1`)
	})

	it('builds an issue path under another repository', () => {
		expect(git_gh_api_path.issue_api_path('42', REPO)).toBe(`repos/${REPO}/issues/42`)
	})

	// The two share one prefix rather than each spelling out the `repo ?? '{owner}/{repo}'` decision.
	it('builds the issue path on top of the repository path', () => {
		expect(git_gh_api_path.issue_api_path('7', REPO)).toBe(
			`${git_gh_api_path.repo_api_path(REPO)}/issues/7`,
		)
	})

	// The listing, the reads and the writes all name the same collection segment, so one issue's path
	// is built on it rather than spelling `/issues` out again (joshuafolkken/kit#1026).
	it('builds the issue path on top of the issue collection', () => {
		expect(git_gh_api_path.issue_api_path('7', REPO)).toBe(
			`${git_gh_api_path.issues_api_path(REPO)}/7`,
		)
	})
})

describe('blocked_by_api_path', () => {
	it('builds the dependencies endpoint under the current repository', () => {
		expect(git_gh_api_path.blocked_by_api_path('1')).toBe(
			`${CURRENT_REPO_PATH}/issues/1/dependencies/blocked_by`,
		)
	})

	// The read appends a page size and the two writes do not, so only the segment is shared — which is
	// why it is a path builder rather than a string constant (joshuafolkken/kit#1026).
	it('builds the dependencies endpoint on top of the issue path', () => {
		expect(git_gh_api_path.blocked_by_api_path('7', REPO)).toBe(
			`${git_gh_api_path.issue_api_path('7', REPO)}/dependencies/blocked_by`,
		)
	})
})

// The merge gate's snapshot reads three endpoints `gh pr view` hid behind one GraphQL query, and two
// of them hang off the head *commit* rather than off the pull request (joshuafolkken/kit#1028).
describe('pull_reviews_api_path', () => {
	it('builds the review listing on top of the pull request path', () => {
		expect(git_gh_api_path.pull_reviews_api_path('7', REPO)).toBe(
			`${git_gh_api_path.pull_api_path('7', REPO)}/reviews`,
		)
	})
})

describe('commit_check_runs_api_path', () => {
	it('keys the check runs on a commit under the current repository', () => {
		expect(git_gh_api_path.commit_check_runs_api_path('abc123')).toBe(
			`${CURRENT_REPO_PATH}/commits/abc123/check-runs`,
		)
	})
})

describe('commit_status_api_path', () => {
	it('keys the combined status on a commit under the current repository', () => {
		expect(git_gh_api_path.commit_status_api_path('abc123')).toBe(
			`${CURRENT_REPO_PATH}/commits/abc123/status`,
		)
	})

	// Two endpoints on one commit, so the shared segment is a builder rather than two literals.
	it('shares the commit segment with the check run path', () => {
		expect(git_gh_api_path.commit_status_api_path('abc123', REPO)).toBe(
			`${git_gh_api_path.commit_api_path('abc123', REPO)}/status`,
		)
	})
})

// A ref name is one path segment: unencoded, `?` and `#` end the path and `/` adds segments.
describe('ref name encoding', () => {
	it.each([
		['feature/x', 'feature%2Fx'],
		['fix?x', 'fix%3Fx'],
		['fix#1', 'fix%231'],
	])('encodes the branch %s in the rules path', (branch, encoded) => {
		expect(git_gh_api_path.branch_rules_api_path(branch)).toBe(
			`${CURRENT_REPO_PATH}/rules/branches/${encoded}`,
		)
	})

	it('encodes the branch in the protection checks path', () => {
		expect(git_gh_api_path.branch_protection_checks_api_path('a/b?c#d', REPO)).toBe(
			`repos/${REPO}/branches/a%2Fb%3Fc%23d/protection/required_status_checks`,
		)
	})

	it('encodes the tag in the tag reference and release paths', () => {
		expect(git_gh_api_path.tag_ref_api_path('v1/rc?#')).toBe(
			`${CURRENT_REPO_PATH}/git/ref/tags/v1%2Frc%3F%23`,
		)
		expect(git_gh_api_path.release_by_tag_api_path('v1/rc?#')).toBe(
			`${CURRENT_REPO_PATH}/releases/tags/v1%2Frc%3F%23`,
		)
	})

	// The repository keeps its `/`: it is two segments, owner and name.
	it('leaves the repository unencoded', () => {
		expect(git_gh_api_path.branch_rules_api_path('main', REPO)).toBe(
			`repos/${REPO}/rules/branches/main`,
		)
	})
})

describe('pull_merge_api_path', () => {
	it('builds the merge endpoint under the current repository', () => {
		expect(git_gh_api_path.pull_merge_api_path('7')).toBe(`${CURRENT_REPO_PATH}/pulls/7/merge`)
	})

	// The merge hangs off the same pull request the reads address, so the segment is shared rather
	// than written out a second time.
	it('shares the pull request segment with the detail path', () => {
		expect(git_gh_api_path.pull_merge_api_path('7', REPO)).toBe(
			`${git_gh_api_path.pull_api_path('7', REPO)}/merge`,
		)
	})
})
