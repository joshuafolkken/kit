import { issue_body_keys } from './issue-body-keys'
import { issue_priority } from './issue-priority'
import { markdown_section } from './markdown-section'

// joshuafolkken/kit#7021: a number a decision rests on names the command that measured it, or says it is
// a prediction. A line under the background, expected-result or expected-effect heading that holds a
// figure but neither a backticked command nor the prediction word is warned about — never refused, since
// a figure is not always a decision. The expected result and the priority line's basis are scanned too:
// a two-minute saving promise sat in both unwarned (joshuafolkken/kit#9708).

const PREDICTION = '予測'
// A backticked command: a code span with an argument, so a bare name such as a file path is no source.
const COMMAND = /`[^`\s]+\s[^`]*`/u
const WARNING = `number with no source (add the command that measured it in backticks, or write ${PREDICTION}): `
// Numbers that are not figures: issue and pull request references, dates and an ordered-list marker.
const NOT_A_FIGURE = /#\d+|\d{4}-\d{2}-\d{2}|^\d+\.\s/gu
// Nor are a file:line location (range or comma list), a round-N label or the digits of a bare code span.
const LOCATION_OR_LABEL = /\.[a-z]+:\d[\d,-]*|\bround-\d+|`[^`\s]+`/gu
// An urgent priority's condition number names a rule, not a figure.
const CRITICAL_CONDITION = new RegExp(issue_priority.CRITICAL_BASIS.source, 'gu')
const DIGIT = /\d/u
// The background declarations whose numbers the template already sources, marks an estimate or reads
// as a date or rule (`issue-template.md`'s declaration table); any other keyed bullet is read as prose.
// The priority line is not one: the basis in its parenthetical is a figure like any other.
const DECLARATION_KEYS = [
	'size',
	'no_split_reason',
	'cause_lane',
	'cause_loss',
	'sample_gate',
	'not_before',
	'measure_absent',
	'measurement',
	'decision_rule',
	'adopt_branch',
] as const

// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function declarations(): ReadonlyArray<string> {
	return DECLARATION_KEYS.map((key) => issue_body_keys.prefix(key))
}

function scanned_headings(): ReadonlyArray<string> {
	return [issue_body_keys.heading('expected'), issue_body_keys.heading('expected_effect')]
}

function text_lines(body: string, heading: string): ReadonlyArray<string> {
	const section = markdown_section.section_lines(body, heading).join('\n')

	return markdown_section.unfenced_lines(section).map((line) => line.trim())
}

function has_no_source(line: string): boolean {
	if (COMMAND.test(line) || line.includes(PREDICTION)) return false
	const figures = line
		.replaceAll(NOT_A_FIGURE, '')
		.replaceAll(LOCATION_OR_LABEL, '')
		.replaceAll(CRITICAL_CONDITION, '')

	return DIGIT.test(figures)
}

// One warning per figure line with no source, background lines first.
function warnings(body: string): ReadonlyArray<string> {
	const prefixes = declarations()
	const background = text_lines(body, issue_body_keys.heading('background')).filter((line) =>
		prefixes.every((prefix) => !line.startsWith(prefix)),
	)

	const scanned = scanned_headings().flatMap((heading) => text_lines(body, heading))

	return [...background, ...scanned]
		.filter((line) => has_no_source(line))
		.map((line) => `${WARNING}${line}`)
}

const figure_source_lint = { COMMAND, warnings }

export { figure_source_lint }
