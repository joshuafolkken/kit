import { describe, expect, it, vi } from 'vitest'
import { git_gh_issue } from './git-gh-issue'
import { git_gh_issue_list } from './git-gh-issue-list'

// joshuafolkken/kit#1067: the page ceiling bounds every listing now, and a bound whose caller cannot
// see it was reached is a silently shortened answer. These wrappers are where the flag either
// reaches a caller or is dropped, so the threading is pinned here rather than left to each command's
// own suite — a wrapper that started discarding it again would leave every one of those green.

vi.mock('./git-gh-issue-list', () => ({
	git_gh_issue_list: { issue_list: vi.fn() },
}))

const mocked_open = vi.mocked(git_gh_issue_list.issue_list)

const LABEL = 'auto-ok'
const REPO = 'joshuafolkken/app-kit'
const TERM = '#858'
const LIMIT = 50
const CAPPED = { json: '[]', is_capped: true }

// Every wrapper takes a different argument list, so each is named with a call rather than with the
// function alone — a table of bare references could not be invoked uniformly.
const WRAPPERS: ReadonlyArray<[string, () => Promise<unknown>]> = [
	['issue_list_recent', async () => await git_gh_issue.issue_list_recent(LIMIT)],
	['issue_list_open_bodies', async () => await git_gh_issue.issue_list_open_bodies(LIMIT)],
	['issue_search_body', async () => await git_gh_issue.issue_search_body(TERM, LIMIT)],
	['issue_list_by_label', async () => await git_gh_issue.issue_list_by_label(LABEL, LIMIT)],
	[
		'issue_list_by_label_summary',
		async () => await git_gh_issue.issue_list_by_label_summary(LABEL, LIMIT),
	],
	[
		'issue_list_by_label_in_repo',
		async () => await git_gh_issue.issue_list_by_label_in_repo(LABEL, LIMIT, REPO),
	],
	['issue_list_recently_closed', async () => await git_gh_issue.issue_list_recently_closed(LIMIT)],
]

// joshuafolkken/kit#4564: the epic auto-close's sweep reads `reopened` off the label listing, and
// joshuafolkken/kit#9234: the pool reads off it the labels that keep an epic from the pickup.
describe('issue_list_by_label', () => {
	it.each(['stateReason', 'labels'])('asks for %s', async (field) => {
		mocked_open.mockClear()
		mocked_open.mockResolvedValue({ json: '[]', is_capped: false })

		await git_gh_issue.issue_list_by_label(LABEL, LIMIT)

		expect(mocked_open).toHaveBeenCalledWith(
			expect.objectContaining({ json_fields: expect.stringContaining(field) as string }),
		)
	})
})

// joshuafolkken/kit#4859: the display ranks by the body's causing-lane minutes, as the pickup does.
describe('issue_list_recent', () => {
	it('asks for the body the ranking reads', async () => {
		mocked_open.mockResolvedValue(CAPPED)

		await git_gh_issue.issue_list_recent(LIMIT)

		expect(mocked_open).toHaveBeenCalledWith(
			expect.objectContaining({ json_fields: expect.stringContaining('body') as string }),
		)
	})
})

// joshuafolkken/kit#1679: the one wrapper that does not list open issues. It is asserted here rather
// than in `issue:scout`'s own suite because what it gets wrong fails silently — a listing asked for
// with the default state answers open issues, which is precisely the scan that already existed.
describe('issue_list_recently_closed', () => {
	it('asks for closed issues ordered by their last update', async () => {
		mocked_open.mockResolvedValue(CAPPED)

		await git_gh_issue.issue_list_recently_closed(LIMIT)

		expect(mocked_open).toHaveBeenCalledWith(
			expect.objectContaining({ state: 'closed', sort: 'updated', limit: LIMIT }),
		)
	})

	// The titles are what the duplicate scan compares, so a field list without them would score every
	// closed row at zero and report the scan as having found nothing.
	it('asks for the titles it compares', async () => {
		mocked_open.mockResolvedValue(CAPPED)

		await git_gh_issue.issue_list_recently_closed(LIMIT)

		expect(mocked_open).toHaveBeenCalledWith(
			expect.objectContaining({ json_fields: expect.stringContaining('title') as string }),
		)
	})
})

// joshuafolkken/kit#1736: `epic:bundle` decides from this listing's own blocker count whether a row
// is worth a per-issue read. Asserted here for the reason the case above is — a field list without
// it fails silently: every row arrives with no count, no row is skipped, the command goes back to one
// request per open issue, and every suite downstream stays green because they all mock this wrapper
// and hand-build rows that carry the field.
describe('issue_list_open_bodies', () => {
	it('asks for the blocker count that saves the per-issue reads', async () => {
		mocked_open.mockResolvedValue(CAPPED)

		await git_gh_issue.issue_list_open_bodies(LIMIT)

		expect(mocked_open).toHaveBeenCalledWith(
			expect.objectContaining({
				json_fields: expect.stringContaining('blocked_by_count') as string,
			}),
		)
	})

	// joshuafolkken/kit#3810: the backlog schema defaults a missing `labels` to none, so a field list
	// without it would read every row as not the release issue and nothing downstream would fail.
	it('asks for the labels that mark the release issue', async () => {
		mocked_open.mockResolvedValue(CAPPED)

		await git_gh_issue.issue_list_open_bodies(LIMIT)

		expect(mocked_open).toHaveBeenCalledWith(
			expect.objectContaining({
				json_fields: expect.stringMatching(/(?:^|,)labels(?:,|$)/u) as string,
			}),
		)
	})
})

describe('the issue listings', () => {
	it.each(WRAPPERS)('%s carries the truncation flag out to its caller', async (_name, call) => {
		mocked_open.mockResolvedValue(CAPPED)

		expect(await call()).toEqual(CAPPED)
	})

	// `undefined` rather than `'[]'` is what keeps "could not read" apart from "nothing is there", and
	// it is the contract joshuafolkken/kit#925 turns on. Threading the flag must not have widened it.
	it.each(WRAPPERS)('%s still answers undefined for a read that failed', async (_name, call) => {
		mocked_open.mockResolvedValue({ json: undefined, is_capped: false })

		expect(await call()).toEqual({ json: undefined, is_capped: false })
	})
})
