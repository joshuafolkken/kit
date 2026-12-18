import { listing_of, listing_outcome } from '#scripts/gh/git-gh-issue-list-fixture'
import type { OpenIssueData } from '#scripts/git/git-schemas'
import { describe, expect, it, vi } from 'vitest'
import { git_next_issues } from './git-next-issues'
import { session_cite } from './session-cite'

vi.mock('#scripts/gh/git-gh-command', () => ({
	git_gh_command: { issue_list_recent: vi.fn() },
}))

const { git_gh_command } = await import('#scripts/gh/git-gh-command')
const issue_list_recent = vi.mocked(git_gh_command.issue_list_recent)

const HEADER = '🗒 Next issues (oldest first on ties):'
const DISPLAY_LIMIT = 5
const OVER_LIMIT_COUNT = 8
const CREATED_EARLIER = '2026-08-01T00:00:00Z'
const CREATED_LATER = '2026-08-02T00:00:00Z'
const CREATED_LATEST = '2026-08-03T00:00:00Z'
const PRIORITY_HIGH = 'priority:high'
const WEEKLY_EFFECT = '## 期待効果\n\n- 効く率: 週 23 回のうち 5 回\n- 1 回あたりの得: 約 250 秒\n'
const EXCLUDED_LABEL_SPELLINGS: ReadonlyArray<string> = [
	'epic',
	'Epic',
	'in-progress',
	'In-Progress',
	// An `epicrun` parks a child here when it needs a decision; proposing it as the next run would
	// propose work that cannot finish (joshuafolkken/kit#861).
	'needs-decision',
	'Needs-Decision',
]

function issue(
	number: number,
	created_at: string,
	labels: ReadonlyArray<string> = [],
): OpenIssueData {
	return {
		number,
		title: `Issue ${String(number)}`,
		labels: labels.map((name) => ({ name })),
		createdAt: created_at,
	}
}

function prioritized_numbers(
	issues: ReadonlyArray<OpenIssueData>,
	completed_issue_number?: number,
): Array<number> {
	return git_next_issues.prioritize(issues, completed_issue_number).map((entry) => entry.number)
}

describe('git_next_issues.prioritize - ordering', () => {
	it('sorts oldest first', () => {
		const issues = [issue(1, CREATED_EARLIER), issue(3, CREATED_LATEST), issue(2, CREATED_LATER)]

		expect(prioritized_numbers(issues)).toEqual([1, 2, 3])
	})

	// Two issues created in one `josh epic` batch can share a timestamp to the second.
	it('breaks a creation-time tie by the lower issue number', () => {
		const issues = [issue(10, CREATED_EARLIER), issue(11, CREATED_EARLIER)]

		expect(prioritized_numbers(issues)).toEqual([10, 11])
	})

	it('caps the result at five', () => {
		const issues = Array.from({ length: OVER_LIMIT_COUNT }, (_, index) =>
			issue(index + 1, `2026-08-0${String(index + 1)}T00:00:00Z`),
		)

		expect(git_next_issues.prioritize(issues)).toHaveLength(DISPLAY_LIMIT)
	})
})

// joshuafolkken/kit#2928: the ranking keys sit above recency, and `order` is the same ranking uncapped.
describe('git_next_issues.prioritize - ranking keys', () => {
	it('puts priority:high, then a verification-path defect, then a waited-on issue ahead of recency', () => {
		const waiting = { ...issue(5, CREATED_LATEST), blockedBy: { nodes: [{ number: 2 }] } }
		const issues = [
			waiting,
			issue(4, CREATED_LATEST),
			issue(3, CREATED_EARLIER, ['bug', 'run:solo']),
			issue(2, CREATED_EARLIER),
			issue(1, CREATED_EARLIER, [PRIORITY_HIGH]),
		]

		expect(prioritized_numbers(issues)).toEqual([1, 3, 2, 4, 5])
	})

	it('orders every candidate without the display cap', () => {
		const issues = Array.from({ length: OVER_LIMIT_COUNT }, (_, index) =>
			issue(index + 1, CREATED_EARLIER),
		)

		expect(git_next_issues.order(issues)).toHaveLength(OVER_LIMIT_COUNT)
	})

	// joshuafolkken/kit#4859: causing-lane minutes rank ahead of oldest-first ties.
	it('puts the issue whose body declares a causing lane ahead of an older one', () => {
		const declared = {
			...issue(1, CREATED_LATER),
			body: '## 背景\n\n- 原因のレーン: 16 分（#4794）\n',
		}

		expect(prioritized_numbers([declared, issue(2, CREATED_EARLIER)])).toEqual([1, 2])
	})

	// joshuafolkken/kit#4861: causes of one lane are ranked by the minutes each lost.
	it('puts the cause that lost more ahead among causes of one lane', () => {
		const lane_body = '## 背景\n\n- 原因のレーン: 98 分（#4794）\n'
		const small = { ...issue(1, CREATED_EARLIER), body: `${lane_body}- 原因の損失: 4 分\n` }
		const large = { ...issue(2, CREATED_LATER), body: `${lane_body}- 原因の損失: 16 分\n` }

		expect(prioritized_numbers([small, large])).toEqual([2, 1])
	})
})

// joshuafolkken/kit#8571: issues declaring one file count each other as dependents.
describe('git_next_issues.order - path overlap', () => {
	it('puts a run of same-file issues ahead of an older non-overlapping one', () => {
		const same_file = '## 変更\n\n- `scripts/run/board/run-board-seat.ts` を直す\n'
		const independent = { ...issue(1, CREATED_EARLIER), body: '- `scripts/lines/limit.ts`\n' }
		const run = [2, 3].map((number) => ({ ...issue(number, CREATED_LATER), body: same_file }))

		expect(prioritized_numbers([independent, ...run])).toEqual([2, 3, 1])
	})
})

describe('git_next_issues.order - estimated size', () => {
	it('orders smaller estimates before weekly gain and missing estimates', () => {
		const background = '## 背景\n\n- 規模見積もり: 約 1 ファイル / '
		const large = {
			...issue(1, CREATED_EARLIER),
			body: `${background}60 行（テスト除く）\n\n${WEEKLY_EFFECT}`,
		}
		const small = { ...issue(2, CREATED_LATER), body: `${background}10 行（テスト除く）` }
		const missing = issue(3, CREATED_EARLIER)

		expect(git_next_issues.order([missing, large, small]).map((entry) => entry.number)).toEqual([
			2, 1, 3,
		])
	})
})

// joshuafolkken/kit#7912: a `bug` label reaches the defect key, above a smaller estimate.
describe('git_next_issues.order - defect key (ac-ac7a05a2)', () => {
	it('puts a bug ahead of a smaller estimate of its priority', () => {
		const small = {
			...issue(1, CREATED_EARLIER),
			body: '## 背景\n\n- 規模見積もり: 約 1 ファイル / 10 行（テスト除く）',
		}
		const bug = issue(2, CREATED_LATER, ['bug'])

		expect(git_next_issues.order([small, bug]).map((entry) => entry.number)).toEqual([2, 1])
	})
})

// joshuafolkken/kit#8541: an issue blocking a priority:high issue reads the label of the issue it
// blocks, so it ranks in the high class ahead of an older plain issue.
describe('git_next_issues.order - blocked priority class', () => {
	it('puts the blocker of a priority:high issue in the high class', () => {
		const urgent = {
			...issue(2, CREATED_EARLIER, [PRIORITY_HIGH]),
			blockedBy: { nodes: [{ number: 3 }] },
		}
		const issues = [issue(1, CREATED_EARLIER), urgent, issue(3, CREATED_LATEST)]

		expect(git_next_issues.order(issues).map((entry) => entry.number)).toEqual([3, 2, 1])
	})
})

// joshuafolkken/kit#5302: the 2026-10-28 queue — one measured time-saver behind newer undeclared
// issues of its priority — puts the time-saver first.
describe('git_next_issues.prioritize - expected effect', () => {
	it('puts the issue that declares an expected effect ahead of older undeclared ones', () => {
		const saver = { ...issue(1, CREATED_LATEST), body: WEEKLY_EFFECT }
		const issues = [saver, issue(2, CREATED_EARLIER), issue(3, CREATED_LATER)]

		expect(prioritized_numbers(issues)).toEqual([1, 2, 3])
	})
})

// joshuafolkken/kit#5310: an upgrade declared to run last queues behind older undeclared issues.
describe('git_next_issues.prioritize - run last', () => {
	it('puts the issue that declares it runs last behind newer undeclared ones', () => {
		const upgrade = { ...issue(3, CREATED_EARLIER), body: '## 背景\n\n- 実施順: 最後\n' }
		const issues = [upgrade, issue(2, CREATED_LATEST), issue(1, CREATED_LATER)]

		expect(prioritized_numbers(issues)).toEqual([1, 2, 3])
	})
})

describe('git_next_issues.prioritize - exclusions', () => {
	// An epic tracks a batch and is never run directly (`queue` receives child issues only), and an
	// in-progress issue is already claimed. The mixed casing covers repos whose label predates the
	// scripts: GitHub keeps the casing a label was created with.
	it.each(EXCLUDED_LABEL_SPELLINGS)('excludes issues labeled %j', (label) => {
		const issues = [issue(1, CREATED_EARLIER), issue(2, CREATED_LATER, [label])]

		expect(prioritized_numbers(issues)).toEqual([1])
	})

	// GitHub applies the `closes #N` side effect asynchronously, so right after the merge the
	// completed issue can still be listed as open.
	it('excludes the just-completed issue by number', () => {
		const issues = [issue(1, CREATED_EARLIER), issue(2, CREATED_LATER)]

		expect(prioritized_numbers(issues, 2)).toEqual([1])
	})

	it('keeps issues with unrelated labels', () => {
		const issues = [issue(1, CREATED_EARLIER, ['bug'])]

		expect(git_next_issues.prioritize(issues)).toHaveLength(1)
	})

	// joshuafolkken/kit#9921: an unverified plan is re-planned by its lane in the target's tree, so a
	// person's `auto-ok` on it makes it a candidate like any other.
	it('keeps an opted-in issue whose plan is unverified', () => {
		const issues = [issue(1, CREATED_EARLIER, ['plan:unverified', 'auto-ok'])]

		expect(prioritized_numbers(issues)).toEqual([1])
	})
})

describe('git_next_issues.format_lines', () => {
	it('renders a header and one numbered row per issue', () => {
		const issues = [issue(9, CREATED_EARLIER), issue(7, CREATED_LATER)]

		expect(git_next_issues.format_lines(issues)).toEqual([
			HEADER,
			`  1. ${session_cite.issue(9, 'Issue 9')}`,
			`  2. ${session_cite.issue(7, 'Issue 7')}`,
		])
	})

	// A bare header with nothing under it reads as an error.
	it('renders nothing when there are no issues', () => {
		expect(git_next_issues.format_lines([])).toEqual([])
	})
})

describe('git_next_issues.fetch_next_issue_lines', () => {
	it('fetches, prioritizes and formats', async () => {
		issue_list_recent.mockResolvedValueOnce(
			listing_of([issue(1, CREATED_EARLIER), issue(2, CREATED_LATER)]),
		)

		expect(await git_next_issues.fetch_next_issue_lines()).toEqual([
			HEADER,
			`  1. ${session_cite.issue(1, 'Issue 1')}`,
			`  2. ${session_cite.issue(2, 'Issue 2')}`,
		])
	})

	it('returns no lines when gh is unavailable', async () => {
		issue_list_recent.mockResolvedValueOnce(listing_outcome(undefined))

		expect(await git_next_issues.fetch_next_issue_lines()).toEqual([])
	})

	// The never-throw contract is local to this function, not delegated to the fetcher's own catch.
	it('returns no lines when the fetch itself rejects', async () => {
		issue_list_recent.mockRejectedValueOnce(new Error('gh exploded'))

		expect(await git_next_issues.fetch_next_issue_lines()).toEqual([])
	})

	it('returns no lines on malformed JSON', async () => {
		issue_list_recent.mockResolvedValueOnce(listing_outcome('not json'))

		expect(await git_next_issues.fetch_next_issue_lines()).toEqual([])
	})

	// This runs after the merge has already succeeded — an unexpected `gh` output shape must not
	// make a completed workflow look failed over a purely informational display.
	it('returns no lines when the payload shape is unexpected', async () => {
		issue_list_recent.mockResolvedValueOnce(listing_of([{ unexpected: true }]))

		expect(await git_next_issues.fetch_next_issue_lines()).toEqual([])
	})
})
