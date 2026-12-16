import { pr_classification } from '#scripts/ci/pr-classification'
import { error_text } from '#scripts/lib/error-message'
import { defect_origin_line } from './defect-origin-line'
import { issue_body_keys } from './issue-body-keys'
import { issue_bug_label } from './issue-bug-label'
import {
	BREAKING_CHANGE_LABEL,
	BUG_LABEL,
	ENHANCEMENT_LABEL,
	has_label_name,
	OTHER_CHANGE_LABEL,
} from './issue-labels'
import { markdown_section } from './markdown-section'

// The non-bug line as the filer wrote it, in either language (joshuafolkken/kit#7210).
const NON_BUG_LINE = new RegExp(
	String.raw`^ {0,3}(?:${issue_body_keys.line_variants('kind', 'non_bug').join('|')})[ \t]*$`,
	'mu',
)
const CLASSIFICATION_LABELS = [BUG_LABEL, ENHANCEMENT_LABEL, BREAKING_CHANGE_LABEL]
const KIND_LABELS: ReadonlyArray<string> = [BUG_LABEL, ENHANCEMENT_LABEL]
const CONFLICT = 'bug and enhancement declarations cannot be combined'
const MISSING_BUG_CLASSIFICATION = 'missing bug classification'
const CONFLICTING_BUG_CLASSIFICATIONS = 'conflicting bug classifications'

interface KindLabelChanges {
	add: ReadonlyArray<string>
	remove: ReadonlyArray<string>
}

// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function background_of(body: string): string {
	return markdown_section.section_lines(body, issue_body_keys.heading('background')).join('\n')
}

function feature_declarations(): ReadonlyArray<string> {
	return [
		issue_body_keys.line('purpose', 'feature'),
		issue_body_keys.line('purpose', 'improvement'),
		issue_body_keys.line('purpose', 'time_saving'),
	]
}

function required_labels(body: string): ReadonlyArray<string> {
	const labels: Array<string> = []
	const background = background_of(body)

	if (issue_bug_label.is_bug_fix(body)) labels.push(BUG_LABEL)

	if (feature_declarations().some((line) => markdown_section.has_unfenced_line(background, line))) {
		labels.push(ENHANCEMENT_LABEL)
	}

	const breaking = issue_body_keys.line('compatibility', 'breaking')

	if (markdown_section.has_unfenced_line(background, breaking)) {
		labels.push(BREAKING_CHANGE_LABEL)
	}

	return labels
}

function missing_labels(body: string, existing: ReadonlyArray<string>): ReadonlyArray<string> {
	return required_labels(body).filter((label) => !has_label_name(existing, label))
}

function labels_for(body: string, existing: ReadonlyArray<string>): ReadonlyArray<string> {
	return [...existing, ...missing_labels(body, existing)]
}

// The kind labels (`bug` / `enhancement`) to add and remove so `existing` matches what `body`
// declares. `breaking-change` follows the compatibility line, not the kind, so it is left alone.
function kind_label_changes(body: string, existing: ReadonlyArray<string>): KindLabelChanges {
	const required = required_labels(body)
	const add = missing_labels(body, existing).filter((label) => KIND_LABELS.includes(label))
	const remove = existing.filter((name) =>
		KIND_LABELS.some((label) => has_label_name([name], label) && !required.includes(label)),
	)

	return { add, remove }
}

function bug_classification_problem(body: string): string | undefined {
	const has_bug = issue_bug_label.is_bug_fix(body)
	const has_non_bug = markdown_section.has_unfenced_line(
		background_of(body),
		issue_body_keys.line('kind', 'non_bug'),
	)

	if (!has_bug && !has_non_bug) return MISSING_BUG_CLASSIFICATION
	if (has_bug && has_non_bug) return CONFLICTING_BUG_CLASSIFICATIONS

	return undefined
}

function label_conflict(body: string): string | undefined {
	const labels = required_labels(body)

	return labels.includes(BUG_LABEL) && labels.includes(ENHANCEMENT_LABEL) ? CONFLICT : undefined
}

// The refusal `josh pr` would give this body filed with `labels`, so a body that cannot ship is
// refused here.
function selection_problem(body: string, labels: ReadonlyArray<string>): string | undefined {
	try {
		pr_classification.select_classification(labels, body)

		return undefined
	} catch (error) {
		return error_text.message_of(error)
	}
}

// A non-bug body whose declarations and `labels` (the ones it is filed with; the body's own when
// left out) resolve to no release classification can only mean `other-change`, so it is written in
// under the non-bug line. Any other body is returned unchanged.
function with_release_classification(
	body: string,
	labels: ReadonlyArray<string> = required_labels(body),
): string {
	const line = pr_classification.declaration(OTHER_CHANGE_LABEL)
	const amended = body.replace(NON_BUG_LINE, (non_bug) => `${non_bug}\n${line}`)

	if (selection_problem(body, labels) === undefined) return body

	return selection_problem(amended, labels) === undefined ? amended : body
}

function release_problem(body: string, labels: ReadonlyArray<string>): string | undefined {
	if (bug_classification_problem(body) !== undefined || label_conflict(body) !== undefined) {
		return undefined
	}

	return selection_problem(with_release_classification(body, labels), labels)
}

function problems(
	body: string,
	labels: ReadonlyArray<string> = required_labels(body),
): ReadonlyArray<string> {
	const found = [
		bug_classification_problem(body),
		label_conflict(body),
		release_problem(body, labels),
		defect_origin_line.problem(body),
		defect_origin_line.reproduction_problem(body),
	]

	return found.filter((problem) => problem !== undefined)
}

const issue_classification = {
	CLASSIFICATION_LABELS,
	kind_label_changes,
	labels_for,
	problems,
	required_labels,
	with_release_classification,
}

export { issue_classification }
