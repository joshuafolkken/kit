import { review_lint_sections, type ReviewSection } from './review-lint-sections'

// The finding-line checks of the review lint `review:submit --review` runs
// (`prompts/review-rubric.md` → "Review output format"): every finding cites `file_path:line_number`
// and a severity, and a `low` carries its `no failure scenario — <what you tried>` line. A round-2 first-round line cites the severity it
// had (`(was high)`) and its resolution instead.

interface ItemRule {
	readonly holds: (block: string) => boolean
	readonly message: string
}

const FILE_LINE = /`[^`\s]+:\d+(?:-\d+)?`/u
const SEVERITY = /\((?:high|medium|low)\)/u
const LOW_MARKER = '(low)'
const NO_FAILURE_SCENARIO = 'no failure scenario —'
const PRIOR_SEVERITY = /\(was (?:high|medium|low)\)/u
const RESOLUTION = /\bresolved\b/u
// The words a verdict line opens with (`prompts/review-rubric.md` → "Review output format" names
// them): the one list the item check, the trace check and the rubric's sentence are read against.
const NO_ISSUES_WORDS = ['No issues', '指摘なし']
const VERDICT_WORDS = ['Traced', 'None', ...NO_ISSUES_WORDS]

// A word, not the start of a longer one: `None` is a verdict, `Nonexistent …` is a finding. Japanese
// has no spaces, so a word ending in a non-ASCII character takes no end boundary.
const WORD_CHAR = String.raw`[\p{L}\p{N}_]`
const ASCII_END = /\w$/u

function word_pattern(word: string): string {
	return ASCII_END.test(word) ? `${word}(?!${WORD_CHAR})` : word
}

function words_pattern(words: ReadonlyArray<string>): string {
	return `(?<!${WORD_CHAR})(?:${words.map((word) => word_pattern(word)).join('|')})`
}

// An item that is a trace, a `No issues` proof or an empty section's `None` is the verdict, not a finding.
const VERDICT_ITEM = new RegExp(`^${words_pattern(VERDICT_WORDS)}`, 'u')

function cites_file_line(block: string): boolean {
	return FILE_LINE.test(block)
}

function states_severity(block: string): boolean {
	return SEVERITY.test(block)
}

// The finding's own severity is its first one; a `(low)` later in its prose is not a severity.
function low_has_scenario_line(block: string): boolean {
	return SEVERITY.exec(block)?.[0] !== LOW_MARKER || block.includes(NO_FAILURE_SCENARIO)
}

function states_prior_severity(block: string): boolean {
	return PRIOR_SEVERITY.test(block)
}

function states_resolution(block: string): boolean {
	return RESOLUTION.test(block)
}

const FINDING_RULES: ReadonlyArray<ItemRule> = [
	{ holds: cites_file_line, message: 'finding without a `file:line` citation' },
	{ holds: states_severity, message: 'finding without a severity (high|medium|low)' },
	{
		holds: low_has_scenario_line,
		message: `low finding without "${NO_FAILURE_SCENARIO} <what you tried>"`,
	},
]

const FIRST_ROUND_RULES: ReadonlyArray<ItemRule> = [
	{ holds: cites_file_line, message: 'first-round line without a `file:line` citation' },
	{ holds: states_prior_severity, message: 'first-round line without "(was <severity>)"' },
	{ holds: states_resolution, message: 'first-round line without "resolved" or "not resolved"' },
]

function first_line(block: string): string {
	return block.split('\n', 1)[0]?.trim() ?? ''
}

function rule_violations(
	block: string,
	heading: string,
	rules: ReadonlyArray<ItemRule>,
): ReadonlyArray<string> {
	const where = `under ### ${heading}: ${first_line(block)}`

	return rules.filter((rule) => !rule.holds(block)).map((rule) => `✖ ${rule.message} ${where}`)
}

function finding_blocks(section: ReviewSection): ReadonlyArray<string> {
	return review_lint_sections
		.item_blocks(section.lines)
		.filter((block) => !VERDICT_ITEM.test(review_lint_sections.item_text(block)))
}

function finding_violations(section: ReviewSection): ReadonlyArray<string> {
	return finding_blocks(section).flatMap((block) =>
		rule_violations(block, section.heading, FINDING_RULES),
	)
}

function first_round_violations(section: ReviewSection): ReadonlyArray<string> {
	return review_lint_sections
		.item_blocks(section.lines)
		.flatMap((block) => rule_violations(block, section.heading, FIRST_ROUND_RULES))
}

const review_lint_findings = {
	NO_ISSUES_WORDS,
	VERDICT_WORDS,
	finding_blocks,
	finding_violations,
	first_round_violations,
	words_pattern,
}

export { review_lint_findings }
