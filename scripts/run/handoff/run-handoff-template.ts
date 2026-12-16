import { issue_body_keys } from '#scripts/issue/issue-body-keys'
import { markdown_section } from '#scripts/issue/markdown-section'
import { plan_consumers_section } from '#scripts/issue/plan-consumers-section'
import { run_headless_keys } from '#scripts/run/headless/run-headless-keys'
import { split_assess } from '#scripts/split/split-assess'
import type { WorkflowHandoff } from './run-handoff-args'

// The brief a consultation session fills in before `run:handoff kickoff`, and the declaration that its
// investigation is done (joshuafolkken/kit#9264). The background lines are the Issue body's own, so the
// child copies them as they stand. A placeholder left in never reads as a declaration, and `issue:file`
// and `issue:plan` judge what is copied exactly as they judge any other filing.

const DECLARATIONS = {
	ja: { prefix: '- 調査済み:', yes: 'はい', no: 'いいえ' },
	en: { prefix: '- Investigated:', yes: 'yes', no: 'no' },
} as const
const DECLARED: ReadonlySet<string> = new Set(
	Object.values(DECLARATIONS).map(({ prefix, yes }) => `${prefix} ${yes}`),
)
const MARK_VALUE = '1'
const KICKOFF_NEW_LINE = /^kickoff\s+new(?:\s|$)/u
const { heading, prefix, size_value, value } = issue_body_keys

function declaration_line(): string {
	const row = DECLARATIONS[issue_body_keys.column()]

	return `${row.prefix} <${row.yes} | ${row.no}>`
}

// The kind decides which of its lines `issue:file` takes: a purpose beside a defect is refused, and a
// defect without its cause or escape reason is.
function kind_lines(): ReadonlyArray<string> {
	const [bug, non_bug] = [value('bug'), value('non_bug')]

	return [
		`${prefix('kind')} <${bug} | ${non_bug}>`,
		`${prefix('purpose')} <${non_bug} only: ${value('feature')} | ${value('improvement')} | …>`,
		`${prefix('origin')} <${bug} only: #<PR> | ${value('unknown')}（…） with ${heading('reproduction')}>`,
		`${prefix('escape_reason')} <${bug} only: …>`,
	]
}

function background_lines(): ReadonlyArray<string> {
	return [
		heading('background'),
		'',
		...kind_lines(),
		`${prefix('judgement')} <${value('not_needed')} | ${value('needed')}（…）>`,
		`${prefix('priority')} <${value('normal')} | ${value('high')}（…） | ${value('critical')}（…）>`,
		`${prefix('size')} ${size_value('<N>', '<M>')}`,
		`${split_assess.reason_prefix()} <${value('cannot_split')} | ${value('better_unsplit')} | ${value('slower_overall')}> — <…>`,
	]
}

// What `run:handoff brief-path` prints after the path. `<N>` counts every file the plan will name,
// tests included, which is what `issue:plan` compares it with.
function text(): string {
	return [
		'Brief template for `kickoff` (delete each line whose `<kind> only` is not yours, then replace every <…> and nothing else — the rest of each line is the format `issue:file` lints, and the child copies it as it stands; <N> counts every file the plan names, tests included):',
		'',
		declaration_line(),
		'',
		...background_lines(),
		'',
		plan_consumers_section.HEADING,
		'',
		'<file:line …>',
	].join('\n')
}

// The line that files a new Issue, the one a brief's investigation and filing rules apply to.
function is_kickoff_new(line: string): boolean {
	return KICKOFF_NEW_LINE.test(line)
}

// A declaration quoted in a code fence is an example.
function is_investigated(brief: string): boolean {
	return markdown_section.unfenced_lines(brief).some((raw) => DECLARED.has(raw.trim()))
}

// The mark the investigation guard stands down on: a `kickoff` whose brief declares it, nothing else.
function environment_of(handoff: WorkflowHandoff, brief: string): Readonly<Record<string, string>> {
	if (handoff.keyword !== 'kickoff' || !is_investigated(brief)) return {}

	return { [run_headless_keys.HANDOFF_INVESTIGATED_KEY]: MARK_VALUE }
}

const run_handoff_template = { environment_of, is_investigated, is_kickoff_new, text }

export { run_handoff_template }
