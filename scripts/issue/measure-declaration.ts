import { z } from 'zod'
import { issue_body_keys } from './issue-body-keys'
import { markdown_section } from './markdown-section'
import { size_estimate } from './size-estimate'

// joshuafolkken/kit#4621: a follow-up measurement ("measure K merges after #N") took a lane for 20–40
// minutes to run one command and compare its value with a bound — work `backlog:drive` can do itself.
// The body declares that command and the bound once, under the background heading, so the drive runs
// it when the issue comes due and closes it on a pass; only a miss or an unreadable value takes a lane.
//
// **The value is the command's last non-empty output line, read as one number.** Anything else — a
// unit, a sentence, a failure — is unreadable, so a person never relies on how a free-text line parses.

const SHAPE = '`<command>` <=|<|>=|> <number>'
const VALUE_PATTERN =
	/^`(?<command>[^`\s][^`]*)`\s*(?<operator><=|>=|<|>)\s*(?<threshold>-?\d+(?:\.\d+)?)$/u
const NUMBER_PATTERN = /^-?\d+(?:\.\d+)?$/u
const VALUE_CELL = 'pnpm josh lane:value cell --table <表> --column <列>'
const EXAMPLE_VALUE = '`pnpm josh lane:net 5168` <= 40'

// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function background_heading(): string {
	return issue_body_keys.heading('background')
}

function prefix(): string {
	return issue_body_keys.prefix('measure_declaration')
}

// joshuafolkken/kit#7021: a number a decision rests on, declared in the same shape so the command that
// measures it is named before the work starts. Every premise line is checked, not only the first.
function premise_prefix(): string {
	return issue_body_keys.prefix('premise')
}

// joshuafolkken/kit#5144: a follow-up whose value no one command prints (an Actions record, an external
// service) says why under the same heading instead, so it files without a declaration.
function absent_prefix(): string {
	return issue_body_keys.prefix('measure_absent')
}

function absent(): string {
	return `${absent_prefix()} <理由>`
}

function declaration_line(): string {
	return `${prefix()} ${SHAPE}`
}

// The refusal ends in a line ready to paste (joshuafolkken/kit#5225).
function example(): string {
	return `${prefix()} ${EXAMPLE_VALUE}`
}

// joshuafolkken/kit#6016: the drive runs the command as written, so a `<merge instant>` left in it is a
// shell syntax error the drive hands to a lane — refused at filing instead. A path never reads as one,
// so a redirect pair such as `<in.txt >out.txt` still files.
const PLACEHOLDER_PATTERN = /<[^\s<>./][^<>./]*>/u
const declaration_schema = z.object({
	command: z.string().trim(),
	operator: z.enum(['<=', '<', '>=', '>']),
	threshold: z.coerce.number(),
})

type MeasureDeclaration = z.infer<typeof declaration_schema>
type Operator = MeasureDeclaration['operator']
type MeasureVerdict = { kind: 'pass' | 'fail'; value: number } | { kind: 'unreadable' }

const COMPARE: Readonly<Record<Operator, (value: number, threshold: number) => boolean>> = {
	'<=': (value, threshold) => value <= threshold,
	'<': (value, threshold) => value < threshold,
	'>=': (value, threshold) => value >= threshold,
	'>': (value, threshold) => value > threshold,
}

// The value after `lead` on every such line under the background heading, in body order.
function background_values(body: string, lead: string): ReadonlyArray<string> {
	const background = markdown_section.section_lines(body, background_heading()).join('\n')

	return markdown_section
		.unfenced_lines(background)
		.map((text) => text.trim())
		.filter((text) => text.startsWith(lead))
		.map((text) => text.slice(lead.length).trim())
}

// The value after `lead` under the background heading, or `undefined` when the body has no such line.
function background_value(body: string, lead: string): string | undefined {
	return background_values(body, lead)[0]
}

function declared_value(body: string): string | undefined {
	return background_value(body, prefix())
}

// Whether the body writes a declaration line — a malformed one is `problems`' refusal — or says why it
// has none; an empty reason says nothing.
function is_stated(body: string): boolean {
	if (declared_value(body) !== undefined) return true

	return (background_value(body, absent_prefix()) ?? '').length > 0
}

function shaped(value: string): MeasureDeclaration | undefined {
	const read = declaration_schema.safeParse(VALUE_PATTERN.exec(value)?.groups)

	return read.success ? read.data : undefined
}

function placeholder_of(declaration: MeasureDeclaration): string | undefined {
	return PLACEHOLDER_PATTERN.exec(declaration.command)?.[0]
}

function placeholder_problem(placeholder: string, lead: string): string {
	return `\`${lead}\` runs its command as written: replace the placeholder \`${placeholder}\` with the value it stands for\n${lead} ${EXAMPLE_VALUE}`
}

function malformed_problem(lead: string): string {
	return `\`${lead}\` must be written ${lead} ${SHAPE}\n${lead} ${EXAMPLE_VALUE}`
}

function value_problems(value: string, lead: string): ReadonlyArray<string> {
	const declaration = shaped(value)

	if (declaration === undefined) return [malformed_problem(lead)]

	const placeholder = placeholder_of(declaration)

	return placeholder === undefined ? [] : [placeholder_problem(placeholder, lead)]
}

function parsed(value: string): MeasureDeclaration | undefined {
	const declaration = shaped(value)

	return declaration === undefined || placeholder_of(declaration) !== undefined
		? undefined
		: declaration
}

// The declaration, or `undefined` when there is none or it does not parse — `issue:file` refuses a
// malformed one, and the drive hands an issue it cannot read to a lane as before.
function parse(body: string): MeasureDeclaration | undefined {
	const value = declared_value(body)

	return value === undefined ? undefined : parsed(value)
}

// Every premise line that parses, in body order; `problems` refuses the rest at filing.
function premises(body: string): ReadonlyArray<MeasureDeclaration> {
	return background_values(body, premise_prefix()).flatMap((value) => parsed(value) ?? [])
}

// The body with every premise line removed.
function without_premises(body: string): string {
	const premise = premise_prefix()

	return markdown_section
		.lines_of(body)
		.filter((line) => !line.trim().startsWith(premise))
		.join('\n')
}

// joshuafolkken/kit#8955: a measurement Issue whose criteria branch on the result ("if any differ, file
// a follow-up" / "if none do, close") always leaves the side that did not happen unchecked, so neither
// `issue:measured` nor `run:cut --deliverable` reads it done. Its criteria record the result only.
const BRANCH_PATTERN = /場合は|あれば|なければ/u

function is_measurement(body: string): boolean {
	return is_stated(body) || size_estimate.declared_files(body) === 0
}

function branch_problems(body: string): ReadonlyArray<string> {
	if (!is_measurement(body)) return []

	const criteria = markdown_section.section_lines(body, issue_body_keys.heading('criteria'))

	return markdown_section
		.unfenced_lines(criteria.join('\n'))
		.filter((line) => BRANCH_PATTERN.test(line))
		.map(
			(line) =>
				`a measurement Issue's criterion branches on the result, so one side stays unchecked — record the result instead and leave a follow-up to the close (issue-comments.md → "A measurement-only Issue"): ${line.trim()}`,
		)
}

// The declaration's problems, then every premise line's, each read as the declaration is, then a
// measurement Issue's branching criteria.
function problems(body: string): ReadonlyArray<string> {
	const value = declared_value(body)
	const declared = value === undefined ? [] : value_problems(value, prefix())
	const premise_lead = premise_prefix()
	const premised = background_values(body, premise_lead).flatMap((premise) =>
		value_problems(premise, premise_lead),
	)

	return [...declared, ...premised, ...branch_problems(body)]
}

function format(declaration: MeasureDeclaration): string {
	return `\`${declaration.command}\` ${declaration.operator} ${String(declaration.threshold)}`
}

function last_line(output: string): string | undefined {
	return output
		.split('\n')
		.map((line) => line.trim())
		.findLast((line) => line.length > 0)
}

function value_of(output: string): number | undefined {
	const last = last_line(output)

	return last !== undefined && NUMBER_PATTERN.test(last) ? Number(last) : undefined
}

// The refusal of a premise whose output `judge` cannot read: the last line it read, and the two ways to
// write one it can — a command printing the number alone, or one table cell (joshuafolkken/kit#7769).
function unreadable_problem(declaration: MeasureDeclaration, output: string): string {
	const last = last_line(output) ?? '(no output)'

	return `${premise_prefix()} ${format(declaration)} is unreadable: its last line \`${last}\` is not a number alone — write a command whose last line is only the number; one cell of a table is \`${VALUE_CELL}\` (measurement.md)`
}

function judge(declaration: MeasureDeclaration, output: string): MeasureVerdict {
	const value = value_of(output)

	if (value === undefined) return { kind: 'unreadable' }

	const is_pass = COMPARE[declaration.operator](value, declaration.threshold)

	return { kind: is_pass ? 'pass' : 'fail', value }
}

const measure_declaration = {
	absent,
	declaration: declaration_line,
	example,
	prefix,
	premise_prefix,
	background_value,
	format,
	is_stated,
	judge,
	parse,
	premises,
	problems,
	unreadable_problem,
	without_premises,
}

export type { MeasureDeclaration, MeasureVerdict }
export { measure_declaration }
