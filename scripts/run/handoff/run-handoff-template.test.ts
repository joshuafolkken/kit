import { escape_reason_lint } from '#scripts/issue/escape-reason-lint'
import { issue_body_keys } from '#scripts/issue/issue-body-keys'
import { issue_classification } from '#scripts/issue/issue-classification'
import { issue_lint_cli } from '#scripts/issue/issue-lint-cli'
import { plan_consumers_section } from '#scripts/issue/plan-consumers-section'
import { size_estimate } from '#scripts/issue/size-estimate'
import { size_estimate_target } from '#scripts/issue/size-estimate-target'
import { run_headless_keys } from '#scripts/run/headless/run-headless-keys'
import { describe, expect, it } from 'vitest'
import type { WorkflowHandoff } from './run-handoff-args'
import { run_handoff_template } from './run-handoff-template'

// joshuafolkken/kit#9264: the kickoff brief template, and the declaration its child is marked by.

const DECLARED_JA = '- 調査済み: はい'
const DECLARED_EN = '- Investigated: yes'
const DECLARED_NO = '- 調査済み: いいえ'
const PLAIN_BRIEF = 'Agreed brief'

function handoff_of(keyword: WorkflowHandoff['keyword']): WorkflowHandoff {
	return { kind: 'workflow', keyword, line: `${keyword} new`, brief_file: 'brief.md' }
}

describe('run_handoff_template.text', () => {
	it.each([
		'kind',
		'purpose',
		'origin',
		'escape_reason',
		'judgement',
		'priority',
		'size',
		'no_split_reason',
	] as const)('carries the %s field', (key) => {
		expect(run_handoff_template.text()).toContain(`\n${issue_body_keys.prefix(key)} `)
	})

	it('carries the declaration line and the consumers section', () => {
		expect(run_handoff_template.text()).toMatch(/^- (?:調査済み|Investigated): </mu)
		expect(run_handoff_template.text()).toContain(`\n${plan_consumers_section.HEADING}\n`)
	})

	// joshuafolkken/kit#9616
	it('tells the writer to replace only each <…> and the child to copy the rest as it stands', () => {
		const [header] = run_handoff_template.text().split('\n', 1)

		expect(header).toContain('replace every <…> and nothing else')
		expect(header).toContain('the child copies it as it stands')
	})
})

// The measured kickoff filled both kinds' lines, and `issue:file` refused the body.
describe('run_handoff_template.text — the lines each kind files', () => {
	const FILLED = new Map<string, string>([
		[issue_body_keys.prefix('purpose'), issue_body_keys.value('improvement')],
		[issue_body_keys.prefix('origin'), '#4201'],
		[issue_body_keys.prefix('escape_reason'), 'no test covered the path'],
	])

	function fill(line: string, kind: string): string {
		const key = line.slice(0, line.indexOf(':') + 1)
		const value = key === issue_body_keys.prefix('kind') ? kind : FILLED.get(key)

		return value === undefined ? line : `${key} ${value}`
	}

	function body_of(kind: 'bug' | 'non_bug', dropped: string | undefined): string {
		return run_handoff_template
			.text()
			.split('\n')
			.filter((line) => dropped === undefined || !line.includes(`<${dropped} only`))
			.map((line) => fill(line, issue_body_keys.value(kind)))
			.join('\n')
	}

	it.each([
		['bug', 'non_bug'],
		['non_bug', 'bug'],
	] as const)('passes the %s checks once the %s lines are deleted', (kind, other) => {
		const body = body_of(kind, issue_body_keys.value(other))

		expect(issue_classification.problems(body)).toEqual([])
		expect(escape_reason_lint.problem(body)).toBeUndefined()
	})

	it('is refused when a defect keeps the purpose line', () => {
		expect(issue_classification.problems(body_of('bug', undefined))).not.toEqual([])
	})
})

// The no-split line is the one that excuses an estimate over the cap, so left unfilled it excuses none.
describe('run_handoff_template.text — the no-split line over the cap', () => {
	const SIZE = issue_body_keys.prefix('size')
	const NO_SPLIT = issue_body_keys.prefix('no_split_reason')

	function over_cap_body(reason: string | undefined): string {
		return run_handoff_template
			.text()
			.split('\n')
			.map((line) => {
				if (line.startsWith(SIZE)) return `${SIZE} ${issue_body_keys.size_value('30', '600')}`

				return reason !== undefined && line.startsWith(NO_SPLIT) ? `${NO_SPLIT} ${reason}` : line
			})
			.join('\n')
	}

	it.each<[string, string | undefined]>([
		['is left unfilled', undefined],
		...size_estimate_target.KINDS.flatMap((kind): Array<[string, string]> => [
			[`names only the kind ${kind}`, `${kind} — <…>`],
			[`keeps the refusal's placeholder after ${kind}`, `${kind}: <理由>`],
		]),
	])('is refused when it %s', (_label, reason) => {
		expect(size_estimate.guide_problem(over_cap_body(reason), undefined)).toContain('the cap')
	})

	it.each([
		`${issue_body_keys.value('cannot_split')} — one deliverable`,
		`${issue_body_keys.value('cannot_split')} — <style> and its markup are one deliverable`,
		'<style> and <script> are one deliverable',
	])('passes with the real reason %s', (reason) => {
		expect(size_estimate.guide_problem(over_cap_body(reason), undefined)).toBeUndefined()
	})
})

// Built at use, not import: the keys and choices follow the session language in force (#9800).
function chosen_values(): Map<string, string> {
	return new Map<string, string>([
		[issue_body_keys.prefix('kind'), issue_body_keys.value('non_bug')],
		[issue_body_keys.prefix('purpose'), issue_body_keys.value('improvement')],
		[issue_body_keys.prefix('judgement'), issue_body_keys.value('not_needed')],
		[issue_body_keys.prefix('priority'), issue_body_keys.value('normal')],
		[
			issue_body_keys.prefix('no_split_reason'),
			`${issue_body_keys.value('better_unsplit')} — one path`,
		],
	])
}

// A choice line keeps its key and takes one choice; the size line keeps its format and takes numbers.
function copied(line: string): string {
	const key = line.slice(0, line.indexOf(':') + 1)
	const chosen = chosen_values().get(key)

	if (chosen !== undefined) return `${key} ${chosen}`

	return line.replace('<N>', '3').replace('<M>', '60')
}

function background_copied(): string {
	const lines = run_handoff_template.text().split('\n')
	const start = lines.indexOf(issue_body_keys.heading('background'))
	const end = lines.indexOf(plan_consumers_section.HEADING)
	const bug_only = `<${issue_body_keys.value('bug')} only`

	return lines
		.slice(start, end)
		.filter((line) => !line.includes(bug_only))
		.map((line) => copied(line))
		.join('\n')
}

function filed_body(): string {
	return [
		issue_body_keys.heading('summary'),
		'',
		'**「起票が遅い」**という改善です。',
		'',
		background_copied(),
		'',
		issue_body_keys.heading('symptom'),
		'',
		'起票が遅い。',
		'',
		issue_body_keys.heading('expected'),
		'',
		'起票が速い。',
		'',
		issue_body_keys.heading('criteria'),
		'',
		'- [ ] 起票が速い',
	].join('\n')
}

// joshuafolkken/kit#9616: the measured child's first `issue:file` was refused on the size line; a brief
// whose placeholders alone are replaced files at the first attempt.
describe('run_handoff_template.text — copied as it stands into a body', () => {
	it('passes the filing lints without a rewrite', () => {
		const body = filed_body()

		expect(issue_lint_cli.filing_problems(body)).toEqual([])
		expect(issue_lint_cli.problems(body)).toEqual([])
		expect(size_estimate.guide_problem(body, undefined, {})).toBeUndefined()
	})
})

describe('run_handoff_template.is_kickoff_new', () => {
	it.each([
		['kickoff new', true],
		['kickoff new "Faster filing"', true],
		['kickoff #5', false],
		['kickoff newer', false],
		['fullrun new', false],
	])('reads %s as %s', (line, expected) => {
		expect(run_handoff_template.is_kickoff_new(line)).toBe(expected)
	})
})

describe('run_handoff_template.is_investigated', () => {
	it.each([DECLARED_JA, DECLARED_EN])('reads the declaration %s', (line) => {
		expect(run_handoff_template.is_investigated(`Brief\n\n${line}\n\n## 背景`)).toBe(true)
	})

	it.each([
		['the unfilled template', run_handoff_template.text()],
		['a declared no', DECLARED_NO],
		['a declaration quoted in a fence', `${DECLARED_NO}\n\n\`\`\`md\n${DECLARED_JA}\n\`\`\``],
		['prose that mentions it', `The brief says ${DECLARED_JA} when it is done`],
		['a brief without the line', PLAIN_BRIEF],
	])('reads no declaration in %s', (_label, brief) => {
		expect(run_handoff_template.is_investigated(brief)).toBe(false)
	})
})

describe('run_handoff_template.environment_of', () => {
	it('marks a kickoff whose brief declares it', () => {
		expect(run_handoff_template.environment_of(handoff_of('kickoff'), DECLARED_JA)).toEqual({
			[run_headless_keys.HANDOFF_INVESTIGATED_KEY]: '1',
		})
	})

	it.each([
		['kickoff', PLAIN_BRIEF],
		['fullrun', DECLARED_JA],
	] as const)('leaves a %s with the brief %s unmarked', (keyword, brief) => {
		expect(run_handoff_template.environment_of(handoff_of(keyword), brief)).toEqual({})
	})
})
