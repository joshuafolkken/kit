import { firing_point } from '#scripts/rules/firing-point'
import { baseline_measure } from './baseline-measure'
import { issue_body_keys } from './issue-body-keys'
import { markdown_section } from './markdown-section'
import { reproduction_measure } from './reproduction-measure'

// A behavior-change Issue owes three headings the ordinary template does not — a firing-point heading
// (the tool call the rule breaks on), a baseline heading (a re-runnable measurement) and a
// reproduction heading (the command and its actual output). This checks them, but only for an Issue
// that declares itself one, and never asks the model to judge whether it is. The declaration, the
// headings and the grammars are the template's, pinned
// by the document test.

// The body declares itself a behavior-change Issue with this exact line under its opening heading.
// Read from the declaration, never inferred, so a code-only Issue is never held to the headings.
// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function declaration_line(): string {
	return issue_body_keys.line('kind', 'behavior_change')
}

function firing_point_heading(): string {
	return issue_body_keys.heading('trigger')
}

function baseline_heading(): string {
	return issue_body_keys.heading('baseline')
}

function reproduction_heading(): string {
	return issue_body_keys.heading('reproduction')
}

function required_headings(): ReadonlyArray<string> {
	return [firing_point_heading(), baseline_heading(), reproduction_heading()]
}

// A template placeholder line — the `<...>` guidance a filed Issue replaces. It is not a firing point.
const PLACEHOLDER_PREFIX = '<'
const BACKTICKED = /`([^`]+)`/u
const WHITESPACE = /\s+/u
// A leading Markdown bullet marker (`- ` / `* `), stripped before the firing-point token is read so a
// bulleted line (`- Bash`) yields `Bash` rather than the dash.
const BULLET_MARKER = /^[-*]\s+/u

// Whether the body declares itself a behavior-change Issue.
function is_target(body: string): boolean {
	return markdown_section.has_line(body, declaration_line())
}

// The required headings a behavior-change body lacks, in template order.
function missing_headings(body: string): ReadonlyArray<string> {
	return required_headings().filter((heading) => !markdown_section.has_line(body, heading))
}

function is_content(line: string): boolean {
	return line.length > 0 && !line.startsWith(PLACEHOLDER_PREFIX)
}

function first_content_line(lines: ReadonlyArray<string>): string | undefined {
	return lines.map((line) => line.trim()).find((line) => is_content(line))
}

// The tool call name written under the firing-point heading, or undefined when the section names none.
// A backticked token wins (`` `Bash` ``); otherwise a leading bullet marker is stripped and the first
// whitespace-delimited word is taken, so both `Bash` and `- Bash` yield `Bash`.
function firing_point_name(body: string): string | undefined {
	const line = first_content_line(markdown_section.section_lines(body, firing_point_heading()))

	if (line === undefined) return undefined

	return BACKTICKED.exec(line)?.[1] ?? line.replace(BULLET_MARKER, '').split(WHITESPACE, 1)[0]
}

function firing_point_problem(body: string): string | undefined {
	const name = firing_point_name(body)

	if (name === undefined) return undefined

	if (firing_point.classify(name) === 'not-delivered') {
		return `firing point \`${name}\` is a real tool call, but no hook can deliver a rule on it`
	}

	if (firing_point.classify(name) === 'unknown') {
		return `firing point \`${name}\` is not on the delivery table (not a recognized tool call)`
	}

	return undefined
}

function baseline_problem(body: string): string | undefined {
	if (
		!markdown_section.has_line(body, baseline_heading()) ||
		baseline_measure.has_command_value(body)
	) {
		return undefined
	}

	return 'baseline must be written as `command → value`, not prose (it has to be re-runnable)'
}

// The reproduction section is checked for format only where the heading is present — a missing heading
// is already reported by `heading_problems`, so reporting it here too would double the message.
function reproduction_problem(body: string): string | undefined {
	if (
		!markdown_section.has_line(body, reproduction_heading()) ||
		reproduction_measure.has_command_output(body)
	) {
		return undefined
	}

	return 'reproduction must be a command and its actual output (a fenced block), not prose ("確認した" is not re-runnable)'
}

function heading_problems(body: string): ReadonlyArray<string> {
	return missing_headings(body).map((heading) => `missing heading: ${heading}`)
}

// Every behavior-change problem a body has, or an empty array. A body that does not declare itself a
// behavior-change Issue has none — the headings are not required of it.
function problems(body: string): ReadonlyArray<string> {
	if (!is_target(body)) return []

	return [
		...heading_problems(body),
		firing_point_problem(body),
		baseline_problem(body),
		reproduction_problem(body),
	].filter((problem): problem is string => problem !== undefined)
}

const behavior_change_lint = {
	is_target,
	firing_point_name,
	problems,
	required_headings,
	declaration_line,
}

export { behavior_change_lint }
