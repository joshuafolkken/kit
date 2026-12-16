import { issue_body_keys } from './issue-body-keys'
import { issue_bug_label } from './issue-bug-label'
import { markdown_section } from './markdown-section'
import { reproduction_measure } from './reproduction-measure'

// The origin line a bug body declares under its background heading: the merged pull request that
// introduced the defect, or "unknown" with the reason it could not be traced. `defect:report` groups
// defects by it, so a bug filed without one is a defect nobody can attribute.

type DefectOrigin = { kind: 'pr'; pr: number } | { kind: 'unknown'; reason: string }

// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function background_heading(): string {
	return issue_body_keys.heading('background')
}

function origin_prefix(): string {
	return issue_body_keys.prefix('origin')
}

function unknown_prefix(): string {
	return issue_body_keys.line('origin', 'unknown')
}

function pr_line(): RegExp {
	return new RegExp(String.raw`^${origin_prefix()} #(?<pr>\d+)$`, 'u')
}

function unknown_line(): RegExp {
	return new RegExp(`^${unknown_prefix()}（(?<reason>[^）]*)）$`, 'u')
}

function origin_forms(): string {
	return `\`${origin_prefix()} #<PR>\` or \`${unknown_prefix()}（<reason>）\``
}

function missing_origin(): string {
	return `missing origin line: a \`${issue_bug_label.bug_declaration_line()}\` body declares ${origin_forms()} under ${background_heading()} (\`pnpm josh defect:origin <N>\` lists candidates)`
}

function malformed_origin(): string {
	return `malformed origin line: write ${origin_forms()} with a non-empty reason`
}

function missing_reproduction(): string {
	return `missing reproduction: a \`${unknown_prefix()}（<reason>）\` bug carries ${issue_body_keys.heading('reproduction')} with a backticked command and its actual output in a fenced block`
}

function origin_lines(body: string): ReadonlyArray<string> {
	const background = markdown_section.section_lines(body, background_heading()).join('\n')
	const prefix = origin_prefix()

	return markdown_section
		.unfenced_lines(background)
		.map((line) => line.trim())
		.filter((line) => line.startsWith(prefix))
}

function parse_unknown(line: string): DefectOrigin | undefined {
	const reason = (unknown_line().exec(line)?.groups?.['reason'] ?? '').trim()

	return reason === '' ? undefined : { kind: 'unknown', reason }
}

function parse_line(line: string): DefectOrigin | undefined {
	const pr = pr_line().exec(line)?.groups?.['pr']

	return pr === undefined ? parse_unknown(line) : { kind: 'pr', pr: Number(pr) }
}

// The declared origin, or `undefined` when the body carries no well-formed origin line.
function parse(body: string): DefectOrigin | undefined {
	const [first] = origin_lines(body)

	return first === undefined ? undefined : parse_line(first)
}

// Why a bug body's origin line is refused, or `undefined` when it is not a bug or the line is sound.
function problem(body: string): string | undefined {
	if (!issue_bug_label.is_bug_fix(body)) return undefined

	const lines = origin_lines(body)

	if (lines.length === 0) return missing_origin()

	return lines.every((line) => parse_line(line) !== undefined) ? undefined : malformed_origin()
}

// An untraced bug owes the lane a way to see it: without a reproduction the run starts by
// investigating. A traced one (a pull request origin) already names where to look, so it owes none.
function reproduction_problem(body: string): string | undefined {
	if (!issue_bug_label.is_bug_fix(body) || parse(body)?.kind !== 'unknown') return undefined

	return reproduction_measure.has_command_output(body) ? undefined : missing_reproduction()
}

const defect_origin_line = {
	malformed_origin,
	missing_origin,
	missing_reproduction,
	parse,
	problem,
	reproduction_problem,
}

export type { DefectOrigin }
export { defect_origin_line }
