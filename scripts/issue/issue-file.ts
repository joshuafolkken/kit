import type { parseArgs } from 'node:util'
import { backlog_triage_decision } from '#scripts/backlog/backlog-triage-decision'
import { epic_issue } from '#scripts/epic/epic-issue'
import { epic_triage } from '#scripts/epic/epic-triage'
import { github_issue_url } from '#scripts/gh/github-issue-url'
import { cli_flags } from '#scripts/lib/cli-flags'
import { issue_area_label } from './issue-area-label'
import { issue_auto_ok } from './issue-auto-ok'
import { issue_backlinks } from './issue-backlinks'
import { issue_classification } from './issue-classification'
import { issue_handoff_filing } from './issue-handoff-filing'
import { FILING_ROUTE_LABELS } from './issue-label-definitions'
import { AUTO_OK_LABEL, has_label_name, RUN_LANE_LABEL, RUN_SOLO_LABEL } from './issue-labels'
import { issue_not_before_label } from './issue-not-before-label'
import { issue_priority } from './issue-priority'
import { issue_run_verdict } from './issue-run-verdict'
import { markdown_section } from './markdown-section'

// The decisions behind `josh issue:file`, kept apart from the command that
// reads the network so each one is a pure answer a test can pin. The filing steps are the command's
// arguments: a label the filing owes is a required option rather than a line to remember.

const ROUTE_PREFIX = 'route:'
const LIST_SEPARATOR = ','
const WORD_SEPARATOR = /\s+/u
const CODE_SPAN = /`/gu
// Prose written against a reference with no space — `(owner/repo#N)`, `owner/repo#N。`, Japanese text
// after the number — is trimmed off, so the anchored parsers below still see the reference itself.
const LEADING_NON_WORD = /^[^\w]+/u
const DIGIT = /\d/u

interface FileArguments {
	answers?: Parameters<typeof issue_run_verdict.run_label_of>[0]
	title: string
	body_file: string
	route: string | undefined
	labels: ReadonlyArray<string>
	// A typed `--label handoff:implementing` outside a handed-off run's own filing (`issue-handoff-filing.ts`).
	handoff_problem?: string | undefined
	repo: string | undefined
	distinct: ReadonlyArray<number>
	// `--found-during <N>`: the work item the filing came from when it is not the checkout's own — a
	// long lane the parent investigated, the Issue a prerequisite or an observation came out of. The
	// filing cap counts per origin (`issue-file-cap.ts`); absent, the finder is read (`issue-file-fold.ts`).
	found_during: string | undefined
	// `--over-cap`: the run is blocked by this filing, a user typed `new`, or it is a reproduced d0
	// defect, so the WIP cap does not
	// hold it (`issue-wip.ts`, `wip-cap.md`).
	is_over_cap: boolean
	// `--no-auto-ok`: an exclusion or verified user prohibition withholds `auto-ok` (`issue-auto-ok.ts`).
	is_auto_ok_opted_out: boolean
	// `--release`: the change reaches a consumer only once published, so the Issue is linked to the
	// repository's release Issue as a blocker (`issue-release-cli.ts`).
	is_release: boolean
	// `--blocks-finder`: an interrupt the finder cannot go on without, so the finder is recorded as
	// blocked by it (`issue-file-interrupt.ts`). An interrupt that blocks nobody omits it (`wip-cap.md`).
	is_blocking_finder: boolean
	// `--check`: every filing step runs and prints its verdict, and nothing is created on GitHub.
	is_check: boolean
	is_prepared?: boolean
}

const OPTIONS = {
	...backlog_triage_decision.OPTIONS,
	'body-file': { type: 'string' },
	route: { type: 'string' },
	label: { type: 'string', multiple: true },
	repo: { type: 'string' },
	distinct: { type: 'string', multiple: true },
	'found-during': { type: 'string' },
	'over-cap': { type: 'boolean' },
	'no-auto-ok': { type: 'boolean' },
	release: { type: 'boolean' },
	'blocks-finder': { type: 'boolean' },
	check: { type: 'boolean' },
	prepare: { type: 'boolean' },
} as const

// The label a `--route` value names, or `undefined` when it names none — read against the route
// labels `issue-labels.ts` defines, so the command cannot apply a route nobody provisions.
function label_of(
	prefix: string,
	value: string | undefined,
	known: ReadonlyArray<string>,
): string | undefined {
	if (value === undefined) return undefined
	const label = value.startsWith(prefix) ? value : `${prefix}${value}`

	return known.includes(label) ? label : undefined
}

const ROUTE_NAMES: ReadonlyArray<string> = FILING_ROUTE_LABELS.map((label) => label.name)

// `--distinct 12,34 --distinct 56` → `[12, 34, 56]`; `undefined` when any entry is not an issue number,
// so a typo is refused rather than read as an acknowledgement of nothing.
function distinct_numbers(values: ReadonlyArray<string>): ReadonlyArray<number> | undefined {
	const numbers = values
		.flatMap((value) => value.split(LIST_SEPARATOR))
		.map((raw) => {
			return Number(raw.trim().replace('#', ''))
		})

	return numbers.every((number) => Number.isSafeInteger(number) && number > 0) ? numbers : undefined
}

type ParsedValues = ReturnType<typeof parseArgs<{ options: typeof OPTIONS }>>['values']

function route_of(values: ParsedValues): string | undefined | false {
	if (values.route === undefined) return undefined

	return label_of(ROUTE_PREFIX, values.route, ROUTE_NAMES) ?? false
}

function has_text(value: string | undefined): value is string {
	return value !== undefined && value.trim() !== ''
}

// `--found-during 3423` or `#3423` → `'3423'`; `undefined` when absent, `false` when it names no single
// issue number, so a typo is refused rather than counted against no origin.
function found_during_of(value: string | undefined): string | undefined | false {
	if (value === undefined) return undefined
	const numbers = distinct_numbers([value])

	return numbers?.length === 1 ? String(numbers[0]) : false
}

type Labelled = Pick<FileArguments, 'route' | 'distinct' | 'found_during'>

// The labelled half of the arguments, or `undefined` when a route, `--distinct` or `--found-during`
// entry is not one the command knows.
function labelled_of(values: ParsedValues): Labelled | undefined {
	const route = route_of(values)
	const distinct = distinct_numbers(values.distinct ?? [])
	const found_during = found_during_of(values['found-during'])

	if (route === false || distinct === undefined || found_during === false) return undefined

	return { route, distinct, found_during }
}

function arguments_of(values: ParsedValues, title: string | undefined): FileArguments | undefined {
	const labelled = labelled_of(values)
	const body_file = values['body-file']

	if (labelled === undefined || !has_text(title) || !has_text(body_file)) return undefined

	return {
		title,
		body_file,
		answers: {
			defect: values.defect,
			verification: values.verification,
			'every-run': values['every-run'],
		},
		...labelled,
		labels: issue_handoff_filing.with_label(values.label ?? [], process.env),
		handoff_problem: issue_handoff_filing.typed_problem(values.label, process.env),
		repo: values.repo,
		is_over_cap: values['over-cap'] === true,
		is_auto_ok_opted_out: values['no-auto-ok'] === true,
		is_release: values.release === true,
		is_blocking_finder: values['blocks-finder'] === true,
		is_check: values.check === true,
		is_prepared: values.prepare === true,
	}
}

// An unknown flag is `undefined` rather than a throw, so the answer is the usage line, not a stack trace.
function parse(argv: ReadonlyArray<string>): FileArguments | undefined {
	const parsed = cli_flags.arguments_of(argv, OPTIONS)
	const args = parsed === undefined ? undefined : arguments_of(parsed.values, parsed.positionals[0])

	if (args === undefined || !has_label_name(args.labels, RUN_SOLO_LABEL)) return args

	return issue_run_verdict.run_label_of({ ...args.answers, solo: true }) === RUN_SOLO_LABEL
		? args
		: undefined
}

// A classification label is the body's to declare, so an extra `--label` naming one the body does not
// declare is dropped rather than applied — the label then always matches what `issue:lint` reads.
function is_undeclared_classification(label: string, body: string): boolean {
	const is_classification = has_label_name(issue_classification.CLASSIFICATION_LABELS, label)

	return is_classification && !has_label_name(issue_classification.required_labels(body), label)
}

// Every label the filing carries: the route when there is one, the classification labels
// the body declares (`issue_classification.labels_for`, which merges case-insensitively), then any
// extra `--label`, then `auto-ok` when the filing is judged in (`issue-auto-ok.ts`) and no `--label`
// already named it, `not-before` while the body's start time is ahead (`issue-not-before-label.ts`), and
// the filed priority's label (the declaration, else its floor) unless a `--label` typed one (`issue-priority.ts`),
// the area the body's paths name unless a `--label` typed one (`issue-area-label.ts`), and `run:manual`
// when a user's prohibition withholds `auto-ok` (`issue_auto_ok.with_manual_label`).
// One request applies them all, so no label is a separate step to forget.
function labels_of(args: FileArguments, body: string, is_auto_ok = false): ReadonlyArray<string> {
	const extra = issue_auto_ok.with_manual_label(
		args.labels.filter((label) => !is_undeclared_classification(label, body)),
		{ is_opted_out: args.is_auto_ok_opted_out, body },
	)
	const declared = [...(args.route === undefined ? [] : [args.route]), ...extra]
	const classified = issue_classification.labels_for(body, declared)
	const labels = issue_area_label.with_label(
		issue_priority.with_label(issue_not_before_label.with_label(classified, body), body),
		body,
	)

	if (!is_auto_ok || has_label_name(labels, AUTO_OK_LABEL)) return labels

	return [...labels, AUTO_OK_LABEL]
}

// Why an `auto-ok` filing with neither `run:lane` nor `run:solo` is refused, or `undefined` when it is
// not. The offer paths hold an untriaged opted-in Issue back until it is judged — `epic:next --lanes`
// every candidate with it — so a run's own filing without the judgement stalls. No default is applied:
// `run:solo` is the answer that keeps a verification defect from running beside others, and only a
// reading of the Issue gives it (`backlogrun-lanes.md`).
function triage_problem(labels: ReadonlyArray<string>): string | undefined {
	const is_owed = has_label_name(labels, AUTO_OK_LABEL) && !epic_triage.has_triage_label(labels)

	if (!is_owed) return undefined

	return `an \`${AUTO_OK_LABEL}\` filing needs \`--label ${RUN_LANE_LABEL}\` or \`--label ${RUN_SOLO_LABEL}\` — \`${RUN_SOLO_LABEL}\` only for a defect in kit's own verification that makes unrelated PRs answer wrongly on main on every run (\`backlogrun-lanes.md\`), else \`${RUN_LANE_LABEL}\` — a flaky one takes \`${RUN_LANE_LABEL}\` and \`priority:critical\``
}

function is_same_repository(target: string, current: string): boolean {
	return target.toLowerCase() === current.toLowerCase()
}

// `owner/repo#N` or a github.com issue URL — the qualified forms the issue template's backlink section
// requires, never a bare `#N`, which resolves to whichever repository renders it. Read through the
// parsers that already know both forms rather than a third pattern.
function without_trailing_prose(text: string): string {
	let end = text.length

	while (end > 0 && !DIGIT.test(text.charAt(end - 1))) end -= 1

	return text.slice(0, end)
}

function is_qualified_reference(word: string): boolean {
	const bare = without_trailing_prose(word.replaceAll(CODE_SPAN, '').replace(LEADING_NON_WORD, ''))

	return (
		epic_issue.parse_epic_reference(bare)?.repo !== undefined ||
		github_issue_url.parse(bare) !== undefined
	)
}

function cites_origin(line: string): boolean {
	return line.split(WORD_SEPARATOR).some((word) => is_qualified_reference(word))
}

// Why a cross-repository filing is refused, or `undefined` when it is not refused. A filing into the
// session's own repository owes no `## Origin`; one into another repository owes the section with a
// qualified reference back to the Issue that found it (`issue-template.md`, the backlink section).
function origin_problem(body: string, target: string, current: string): string | undefined {
	if (is_same_repository(target, current)) return undefined
	const lines = markdown_section.section_lines(body, issue_backlinks.ORIGIN_HEADING)

	if (lines.some((line) => cites_origin(line))) return undefined

	return `filing into ${target} from ${current} needs a \`${issue_backlinks.ORIGIN_HEADING}\` section citing the originating Issue as \`owner/repo#N\` or its URL`
}

// The duplicate candidates the caller has not declared separate. The scan cannot tell a duplicate from
// a neighbor — that is a reading of each candidate (`issue-fold-existing.md`) — so the command holds
// the filing until every title match it printed is named back with `--distinct`.
function unacknowledged(
	candidates: ReadonlyArray<number>,
	distinct: ReadonlyArray<number>,
): ReadonlyArray<number> {
	return candidates.filter((candidate) => !distinct.includes(candidate))
}

// The candidates the filing has already answered: its `--distinct` numbers and, filing into this
// repository, its `--found-during` origin. The work the finding turned up during is never its duplicate,
// though a body citing it makes the scout name it (joshuafolkken/kit#4762). The origin is an Issue here,
// so in another repository the same number is an unrelated Issue the scout may rightly hold.
function acknowledged(
	args: Pick<FileArguments, 'distinct' | 'found_during'>,
	target: string,
	current: string,
): ReadonlyArray<number> {
	if (args.found_during === undefined || !is_same_repository(target, current)) return args.distinct

	return [...args.distinct, Number(args.found_during)]
}

const issue_file = {
	parse,
	labels_of,
	origin_problem,
	triage_problem,
	unacknowledged,
	acknowledged,
	is_same_repository,
}

export type { FileArguments }
export { issue_file }
