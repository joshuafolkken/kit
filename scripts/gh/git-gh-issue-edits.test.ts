import { beforeEach, describe, expect, it, vi } from 'vitest'
import { git_gh_issue_edits } from './git-gh-issue-edits'
import { git_gh_issue_graphql } from './git-gh-issue-graphql'
import { git_gh_transport } from './git-gh-transport'

const query = vi.spyOn(git_gh_transport, 'query')
const repository = vi.spyOn(git_gh_issue_graphql, 'repository_variables_of')
const ISSUE = '42'

// A deleted revision's `diff` arrives as JSON `null`, spelled here as the raw node text.
const DELETED = '{"diff":null}'

function answer(nodes: ReadonlyArray<string>): string {
	return `{"data":{"repository":{"issue":{"userContentEdits":{"nodes":[${nodes.join(',')}]}}}}}`
}

function revision(diff: string): string {
	return JSON.stringify({ diff })
}

beforeEach(() => {
	repository.mockReturnValue({ owner: 'o', name: 'r' })
})

describe('git_gh_issue_edits.body_revisions', () => {
	it('answers each recorded revision, dropping a deleted one', async () => {
		query.mockResolvedValueOnce(answer([revision('new'), DELETED, revision('old')]))

		expect(await git_gh_issue_edits.body_revisions(ISSUE)).toStrictEqual(['new', 'old'])
		expect(query.mock.lastCall?.[0].variables).toStrictEqual({ owner: 'o', name: 'r', number: 42 })
	})

	it('answers undefined when the query fails or answers another shape', async () => {
		query.mockResolvedValueOnce(undefined)
		expect(await git_gh_issue_edits.body_revisions(ISSUE)).toBeUndefined()

		query.mockResolvedValueOnce('{"data":null}')
		expect(await git_gh_issue_edits.body_revisions(ISSUE)).toBeUndefined()
	})

	it('answers undefined and sends nothing without a repository', async () => {
		repository.mockReturnValueOnce(undefined)
		query.mockClear()

		expect(await git_gh_issue_edits.body_revisions(ISSUE)).toBeUndefined()
		expect(query).not.toHaveBeenCalled()
	})
})
