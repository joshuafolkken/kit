import { epic_audit_logic } from '#scripts/epic/epic-audit'
import { issue_body_keys } from './issue-body-keys'
import { issue_template_section } from './issue-template-section'
import { markdown_section } from './markdown-section'
import { session_cite } from './session-cite'

// joshuafolkken/kit#8799: rework of delivered work that fell short of its Issue or the owner's
// expectation — quality, speed, cost or look — is a defect. A non-defect body that cites a merged
// pull request or a closed Issue in its summary or background, with no new goal set after that
// delivery, is such rework filed as an enhancement. The one judgement `issue:file` refuses on and
// `issue:rework-candidates` lists by; the caller reads which cited numbers are delivered
// (`rework-reference-state.ts`) and passes them in.

// Declarations that cite finished work by contract, not as work the Issue reworks: the sibling to run
// after, the merge a sample waits on, the rule's source, the lane or park a cause lost, the refactor first.
const NON_CITING_KEYS = [
	'order',
	'sample_gate',
	'decision_rule',
	'cause_lane',
	'cause_park',
	'refactor_first',
] as const
// A same-repository `#<N>`: not `owner/repo#<N>`, an HTML entity `&#<N>` or a `##` heading.
const REFERENCE = /(?<![\w/&#])#(?<number>\d+)\b/gu

// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function non_bug_declaration(): string {
	return issue_body_keys.line('kind', 'non_bug')
}

function new_goal_prefix(): string {
	return issue_body_keys.prefix('new_goal')
}

function background_of(body: string): string {
	return markdown_section.section_lines(body, issue_body_keys.heading('background')).join('\n')
}

function has_new_goal(body: string): boolean {
	const prefix = new_goal_prefix()

	return markdown_section
		.unfenced_lines(body)
		.some((line) => line.trim().startsWith(prefix) && line.trim() !== prefix)
}

// A non-defect declaration with no new goal: the body whose citations are worth reading.
function is_unexplained_non_defect(body: string): boolean {
	return (
		markdown_section.has_unfenced_line(background_of(body), non_bug_declaration()) &&
		!has_new_goal(body)
	)
}

// A parent line names the epic the Issue sits in, in every spelling `epic:audit` reads.
function is_citing(line: string, non_citing: ReadonlyArray<string>): boolean {
	const text = line.trim()

	return (
		!epic_audit_logic.has_parent_marker(text) &&
		non_citing.every((prefix) => !text.startsWith(prefix))
	)
}

function numbers_in(line: string): ReadonlyArray<number> {
	return [...line.matchAll(REFERENCE)].map((match) => Number(match.groups?.['number']))
}

function section_text(body: string, heading: string): ReadonlyArray<string> {
	return markdown_section.unfenced_lines(markdown_section.section_lines(body, heading).join('\n'))
}

// Every `#<N>` the summary and background cite outside fences, parent and contract lines, once each.
function references(body: string): ReadonlyArray<number> {
	const headings = [issue_body_keys.heading('summary'), issue_body_keys.heading('background')]
	const lines = headings.flatMap((heading) => section_text(body, heading))
	const non_citing = NON_CITING_KEYS.map((key) => issue_body_keys.prefix(key))
	const citing = lines.filter((line) => is_citing(line, non_citing))

	return [...new Set(citing.flatMap((line) => numbers_in(line)))]
}

// The numbers whose state decides the judgement: `[]` unless the body is an unexplained non-defect.
function cited(body: string): ReadonlyArray<number> {
	return is_unexplained_non_defect(body) ? references(body) : []
}

// The delivered work `body` reworks while filed as a non-defect; `[]` when it is not such rework.
function reworked(body: string, delivered: ReadonlySet<number>): ReadonlyArray<number> {
	return cited(body).filter((number) => delivered.has(number))
}

function message(numbers: ReadonlyArray<number>): string {
	const listed = numbers.map((number) => session_cite.issue(number)).join(', ')

	return `rework filed as a non-defect: the body cites delivered work (${listed}) and declares \`${non_bug_declaration()}\` with no new goal. Work that fell short of its Issue or the owner's expectation (quality, speed, cost, look) is a defect — write \`${issue_body_keys.line('kind', 'bug')}\` and \`${issue_body_keys.prefix('origin')} #<PR>\`; a goal set after that delivery — add \`${new_goal_prefix()} <when it was set, and what it is>\` (${issue_template_section.pointer('kind')}).`
}

function problem(body: string, delivered: ReadonlySet<number>): string | undefined {
	const numbers = reworked(body, delivered)

	return numbers.length === 0 ? undefined : message(numbers)
}

const rework_classification = { cited, problem, references, reworked }

export { rework_classification }
