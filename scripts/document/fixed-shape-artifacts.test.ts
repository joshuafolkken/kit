import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { issue_backlinks } from '#scripts/issue/issue-backlinks'
import { issue_lint } from '#scripts/issue/issue-lint'
import { describe, expect, it } from 'vitest'

// The issue template is the single-source document for the headings the issue linters enforce
// (joshuafolkken/kit#2123). This pins that the linters' headings still exist there, so the two cannot
// drift apart.

function read_repo_file(relative_path: string): string {
	return readFileSync(fileURLToPath(new URL(`../../${relative_path}`, import.meta.url)), 'utf8')
}

const ISSUE_TEMPLATE = 'prompts/collaboration-workflow/issue-template.md'

describe('issue:lint agrees with issue-template.md', () => {
	const document = read_repo_file(ISSUE_TEMPLATE)

	it.each(issue_lint.REQUIRED_HEADINGS)('the template defines the heading %s', (heading) => {
		expect(document).toContain(heading)
	})

	it('the template opens with the summary issue:file requires', () => {
		const template = document.slice(document.indexOf('````md') + '````md'.length)

		expect(issue_lint.starts_with_summary(template)).toBe(true)
	})
})

describe('issue_backlinks agrees with issue-template.md', () => {
	const document = read_repo_file(ISSUE_TEMPLATE)

	it.each([
		issue_backlinks.ORIGIN_HEADING,
		issue_backlinks.UPSTREAM_ISSUES_HEADING,
		issue_backlinks.UPSTREAM_CANDIDATE_HEADING,
	])('the template defines the backlink heading %s', (heading) => {
		expect(document).toContain(heading)
	})
})
