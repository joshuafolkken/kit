import { issue_body_keys } from '#scripts/issue/issue-body-keys'
import { markdown_section } from '#scripts/issue/markdown-section'

// The part of an Issue body that can declare the files a lane edits. The template's observed-behaviour,
// expected-behaviour and reproduction sections (`issue-template.md`) describe what happens, so a path
// there is a reference, not an edit target: joshuafolkken/kit#9420 named `prompts/performance.md` under
// its expected-behaviour section as the rule's source, and a lane planning that file yielded to it although #9420 never
// edited it (joshuafolkken/kit#9424).

// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function descriptive_headings(): ReadonlyArray<string> {
	return [
		issue_body_keys.heading('symptom'),
		issue_body_keys.heading('expected'),
		issue_body_keys.heading('reproduction'),
	]
}

// A heading written in either column matches (`issue_body_keys.canonical_line`).
function without_section(body: string, heading: string): string {
	return markdown_section.map_section(
		body,
		(line) => issue_body_keys.canonical_line(line).trim() === heading,
		() => '',
	)
}

// `body` with each descriptive section's content removed, its heading kept.
function editing_text(body: string): string {
	let text = body

	for (const heading of descriptive_headings()) text = without_section(text, heading)

	return text
}

const backlog_declared_text = { editing_text }

export { backlog_declared_text }
