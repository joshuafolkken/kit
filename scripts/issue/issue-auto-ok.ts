import { issue_body_keys } from './issue-body-keys'
import {
	AUTO_OK_LABEL,
	BREAKING_CHANGE_LABEL,
	DEFERRED_LABEL,
	EPIC_LABEL,
	HANDOFF_IMPLEMENTING_LABEL,
	has_label_name,
	NEEDS_HUMAN_REVIEW_LABEL,
	RELEASE_LABEL,
	RUN_MANUAL_LABEL,
} from './issue-labels'
import { issue_template_section } from './issue-template-section'
import { markdown_section } from './markdown-section'

// Whether `josh issue:file` applies `auto-ok` to the Issue it files, judged against the criteria
// `docs/how-to/run-backlog.md` records rather than the context the filing happens in, so a filing a
// person asked for (`kickoff new`) is judged the same as one an agent makes on its own. The answer is
// a pure reading of the filing — its labels, its body and its target — so `backlogrun`'s judgement
// of an Issue already open reuses `exclusion_of` rather than a second list (joshuafolkken/kit#3854).
// The order: `--no-auto-ok`, a filing to another repository (whose own `backlogrun` would implement
// and merge it though nobody opted that repository in), a label that keeps a person in the loop, and
// last the body's recorded user prohibition or judgement declaration (`JUDGEMENT_NEEDED` / `JUDGEMENT_NOT_NEEDED`): whether a
// policy decision or an external account is needed before merge (a visual check that cannot be fixed
// after merge declares its reason — `visual_check_lint`).

interface AutoOkFiling {
	// `--no-auto-ok`: an existing exclusion or a verified original user prohibition.
	is_opted_out: boolean
	is_cross_repository: boolean
	// Every label the filing carries, including the ones the body's declarations add.
	labels: ReadonlyArray<string>
	body: string
}

interface AutoOkDecision {
	is_applied: boolean
	reason: string
}

// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function background_heading(): string {
	return issue_body_keys.heading('background')
}

function judgement_not_needed(): string {
	return issue_body_keys.line('judgement', 'not_needed')
}

function judgement_needed(): string {
	return issue_body_keys.line('judgement', 'needed')
}

function declaration_problem_text(): string {
	return `declare under \`${background_heading()}\` whether a person's judgement (a policy decision, an external account) is needed before merge: \`${judgement_not_needed()}\` or \`${judgement_needed()}（<which one>）\` — exactly one (${issue_template_section.pointer('judgement')})`
}

function decision_problem_text(): string {
	return `a decision rule citing a measurement Issue determines the choice; declare \`${judgement_not_needed()}\` and record the applied result and reason in an Issue comment`
}

const OPTED_OUT: AutoOkDecision = { is_applied: false, reason: '--no-auto-ok declared' }
const CROSS_REPOSITORY: AutoOkDecision = {
	is_applied: false,
	reason: 'the Issue is filed to another repository',
}

function judgement(): AutoOkDecision {
	return { is_applied: false, reason: `the body declares \`${judgement_needed()}\`` }
}

const APPLIED: AutoOkDecision = {
	is_applied: true,
	reason: 'no exclusion holds and the body declares no judgement is needed',
}
const USER_CONSTRAINT: AutoOkDecision = {
	is_applied: false,
	reason: 'a user prohibition is recorded under 自動実行の制約',
}

function constraint_heading(): string {
	return issue_body_keys.heading('auto_execution_constraint')
}

function constraint_source(): string {
	return `${issue_body_keys.prefix('constraint_source')} user`
}

function constraint_reference(): string {
	return `${issue_body_keys.prefix('constraint_reference')} `
}

function constraint_instruction(): string {
	return `${issue_body_keys.prefix('constraint_instruction')} `
}

function constraint_problem(): string {
	return `--no-auto-ok without an exclusion needs ${constraint_heading()}: ${constraint_source()}, ${constraint_reference()}<original user prompt or comment URL>, ${constraint_instruction()}<verbatim prohibition>; verify the cited user instruction, not an agent inference or a later judgement. Kickoff ending at planning is not an opt-out.`
}

function user_constraint_of(body: string): AutoOkDecision | undefined {
	const section = markdown_section.section_lines(body, constraint_heading()).join('\n')
	const lines = markdown_section.unfenced_lines(section).map((line) => line.trim())
	const has_fields = [constraint_reference(), constraint_instruction()].every((prefix) =>
		lines.some((line) => line.startsWith(prefix) && line.slice(prefix.length).trim() !== ''),
	)

	return has_fields && lines.includes(constraint_source()) ? USER_CONSTRAINT : undefined
}

// Whether the body still holds the constraint section at all, complete or not: only its removal
// lifts the `run:manual` a filing applied from it (joshuafolkken/kit#9997).
function has_constraint_section(body: string): boolean {
	return markdown_section.section_lines(body, constraint_heading()).length > 0
}

// The labels that keep a person in the loop, each with the reason it withholds `auto-ok`. A
// `breaking-change` declared in the body arrives here as its label, added before the decision.
const EXCLUDED_LABELS: ReadonlyArray<readonly [string, string]> = [
	[RELEASE_LABEL, 'a release is Tier C'],
	[BREAKING_CHANGE_LABEL, 'a breaking change needs a person to accept the migration'],
	[DEFERRED_LABEL, 'the Issue is deferred'],
	[NEEDS_HUMAN_REVIEW_LABEL, 'a person reviews the change before it lands'],
	[EPIC_LABEL, 'an epic is opted in by a person, and that opts in every descendant'],
	[
		HANDOFF_IMPLEMENTING_LABEL,
		'filed by a handed-off fullrun/halfrun/prrun new, which implements it itself',
	],
	[RUN_MANUAL_LABEL, 'a person starts it'],
]

// The first label that withholds `auto-ok`, or `undefined` when none of them is present.
function exclusion_of(labels: ReadonlyArray<string>): AutoOkDecision | undefined {
	const found = EXCLUDED_LABELS.find(([label]) => has_label_name(labels, label))

	if (found === undefined) return undefined

	return { is_applied: false, reason: `a \`${found[0]}\` Issue — ${found[1]}` }
}

function background_lines(body: string): ReadonlyArray<string> {
	const background = markdown_section.section_lines(body, background_heading()).join('\n')

	return markdown_section.unfenced_lines(background).map((line) => line.trim())
}

// `true` / `false` for a declared need, `undefined` when the background declares neither or both.
function judgement_of(body: string): boolean | undefined {
	const lines = background_lines(body)
	const not_needed = judgement_not_needed()
	const needed = judgement_needed()
	const is_not_needed = lines.some((line) => line.startsWith(not_needed))
	const is_needed = lines.some((line) => line.startsWith(needed))

	return is_not_needed === is_needed ? undefined : is_needed
}

// The reason after `judgement_needed()` (its parentheses included), or `undefined` unless the body
// declares a person's judgement is needed — what `visual_check_lint` reads.
function judgement_reason(body: string): string | undefined {
	if (judgement_of(body) !== true) return undefined
	const needed = judgement_needed()

	return background_lines(body)
		.find((line) => line.startsWith(needed))
		?.slice(needed.length)
		.trim()
}

// Whether the body declares a person's judgement is needed — the reading `body_decision` withholds
// `auto-ok` by, so `backlogrun`'s judgement of an open Issue refuses the same bodies (joshuafolkken/kit#7856).
function declares_judgement_needed(body: string): boolean {
	return judgement_of(body) === true
}

// Why the filing is refused for its declaration, or `undefined` when it declares exactly one answer.
function declaration_problem(body: string): string | undefined {
	return judgement_of(body) === undefined ? declaration_problem_text() : undefined
}

function decision_problem(body: string): string | undefined {
	if (judgement_of(body) !== true) return undefined
	const rule_prefix = issue_body_keys.prefix('decision_rule')
	const has_rule = background_lines(body).some(
		(line) => line.startsWith(rule_prefix) && /#[1-9]\d*\b/u.test(line),
	)

	return has_rule ? decision_problem_text() : undefined
}

function body_decision(body: string): AutoOkDecision {
	return user_constraint_of(body) ?? (judgement_of(body) === false ? APPLIED : judgement())
}

function decide(filing: AutoOkFiling): AutoOkDecision {
	if (filing.is_opted_out) return OPTED_OUT
	if (filing.is_cross_repository) return CROSS_REPOSITORY

	return exclusion_of(filing.labels) ?? body_decision(filing.body)
}

function opt_out_problem(filing: AutoOkFiling): string | undefined {
	if (!filing.is_opted_out || user_constraint_of(filing.body) !== undefined) return undefined
	const without_opt_out = decide({ ...filing, is_opted_out: false })

	return without_opt_out.is_applied ? constraint_problem() : undefined
}

// The filing a user kept from backlogrun is one they start (joshuafolkken/kit#9234): `--no-auto-ok`
// together with their recorded prohibition. An exclusion alone says nothing about who starts it. A
// typed `auto-ok` is dropped beside the label, which outranks it.
function with_manual_label(
	labels: ReadonlyArray<string>,
	filing: Pick<AutoOkFiling, 'is_opted_out' | 'body'>,
): ReadonlyArray<string> {
	const is_prohibited = filing.is_opted_out && user_constraint_of(filing.body) !== undefined
	const is_typed = has_label_name(labels, RUN_MANUAL_LABEL)

	if (!is_prohibited && !is_typed) return labels
	const kept = labels.filter((label) => !has_label_name([label], AUTO_OK_LABEL))

	return is_typed ? kept : [...kept, RUN_MANUAL_LABEL]
}

function line_of(decision: AutoOkDecision): string {
	return `auto-ok: ${decision.is_applied ? 'applied' : 'not applied'} — ${decision.reason}`
}

const issue_auto_ok = {
	constraint_heading,
	declaration_problem,
	declares_judgement_needed,
	decide,
	decision_problem,
	exclusion_of,
	has_constraint_section,
	judgement_reason,
	line_of,
	opt_out_problem,
	user_constraint_of,
	with_manual_label,
}

export type { AutoOkDecision, AutoOkFiling }
export { issue_auto_ok }
