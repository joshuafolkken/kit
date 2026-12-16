import { issue_body_keys } from './issue-body-keys'
import { issue_template_section } from './issue-template-section'
import { markdown_section } from './markdown-section'
import { size_estimate } from './size-estimate'

// joshuafolkken/kit#5190: #5162 carried "aggregate the transcripts and record it as an Issue comment"
// beside a six-file implementation; the aggregation's output filled the lane's context before the
// implementation began and cut the session. The aggregation is a mergeable result of its own, so a body
// asking for both is refused and the aggregation routed to a prior `--route split` Issue — the
// implementation Issue then starts from the comment it cites.

const CRITERION_PREFIX = '- ['
// Recording on an Issue, not a feature that posts a PR comment: every one of these words names the
// lane's own act.
const RECORDING_WORDS: ReadonlyArray<string> = ['Issue', 'コメント', '記録']
// What is recorded: an aggregation, or a measurement — #5202's before / after reach count, which carried
// no aggregation word and passed (joshuafolkken/kit#5238). One of them is enough.
const SUBJECT_WORDS: ReadonlyArray<string> = ['集計', '計測', 'before', '変更前後']
// A criterion citing the prior aggregation Issue is the implementation this rule asks for.
const ISSUE_REFERENCE = /#\d+/u
// The implementation the estimate declares: a prior aggregation Issue may add a script or two of its own,
// with their tests, which the estimate counts (joshuafolkken/kit#8589).
const IMPLEMENTATION_FILES = 5

// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function refusal(): string {
	return `an acceptance criterion records an aggregation or a measurement as an Issue comment beside an implementation of ${String(IMPLEMENTATION_FILES)}+ files — file it as a prior Issue (\`--route split\`) and cite its comment under ${issue_body_keys.heading('background')} in this one; ${issue_template_section.pointer('declarations')}`
}

function is_aggregation_criterion(line: string): boolean {
	const text = line.trim()

	if (!text.startsWith(CRITERION_PREFIX) || ISSUE_REFERENCE.test(text)) return false

	return (
		SUBJECT_WORDS.some((word) => text.includes(word)) &&
		RECORDING_WORDS.every((word) => text.includes(word))
	)
}

function has_aggregation_criterion(body: string): boolean {
	const criteria = markdown_section
		.section_lines(body, issue_body_keys.heading('criteria'))
		.join('\n')

	return markdown_section.unfenced_lines(criteria).some((line) => is_aggregation_criterion(line))
}

function declares_implementation(body: string): boolean {
	return (size_estimate.declared_files(body) ?? 0) >= IMPLEMENTATION_FILES
}

// The refusal for a body carrying both; empty for an aggregation alone or an implementation alone.
function problems(body: string): ReadonlyArray<string> {
	return has_aggregation_criterion(body) && declares_implementation(body) ? [refusal()] : []
}

const aggregation_split = { IMPLEMENTATION_FILES, problems }

export { aggregation_split }
