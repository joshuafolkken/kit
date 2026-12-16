import { issue_body_keys } from './issue-body-keys'
import { issue_bug_label } from './issue-bug-label'
import { issue_template_section } from './issue-template-section'
import { markdown_section } from './markdown-section'

// joshuafolkken/kit#8941: a bug body names why the existing tests missed the defect, so its tests are
// written to close that reason — red on the same kind of miss — rather than to pin the one case seen.
// Only filing checks it, as with the leading summary: bugs filed before the rule have no such line,
// and `issue:body` / `issue:kind` rewrite them.

// A template placeholder (a whole `<...>` value) is guidance the filer replaces, not a reason.
const PLACEHOLDER = /^<[^>]*>$/u

// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function background_heading(): string {
	return issue_body_keys.heading('background')
}

function escape_prefix(): string {
	return issue_body_keys.prefix('escape_reason')
}

function escape_lines(body: string, prefix: string): ReadonlyArray<string> {
	const background = markdown_section.section_lines(body, background_heading()).join('\n')

	return markdown_section
		.unfenced_lines(background)
		.map((line) => line.trim())
		.filter((line) => line.startsWith(prefix))
}

function is_reason(line: string, prefix: string): boolean {
	const reason = line.slice(prefix.length).trim()

	return reason.length > 0 && !PLACEHOLDER.test(reason)
}

function names_reason(body: string): boolean {
	const prefix = escape_prefix()

	return escape_lines(body, prefix).some((line) => is_reason(line, prefix))
}

// The refusal of a bug body with no escape reason under its background heading; `undefined` for a
// body that names one or is not a bug.
function problem(body: string): string | undefined {
	if (!issue_bug_label.is_bug_fix(body) || names_reason(body)) return undefined

	return `missing escape reason: a \`${issue_bug_label.bug_declaration_line()}\` body declares \`${escape_prefix()} <why the existing tests missed it>\` under ${background_heading()}, and its tests close that reason (red on the same kind of miss, not one pinned case) — ${issue_template_section.document_name()}`
}

const escape_reason_lint = { problem }

export { escape_reason_lint }
