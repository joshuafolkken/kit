import { issue_body_keys } from './issue-body-keys'
import { markdown_section } from './markdown-section'

// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function bug_declaration_line(): string {
	return issue_body_keys.line('kind', 'bug')
}

function is_bug_fix(body: string): boolean {
	const background = markdown_section
		.section_lines(body, issue_body_keys.heading('background'))
		.join('\n')

	return markdown_section.has_unfenced_line(background, bug_declaration_line())
}

const issue_bug_label = { bug_declaration_line, is_bug_fix }

export { issue_bug_label }
