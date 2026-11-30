import { epic_graph, type EpicChild } from '#scripts/epic/epic-graph'
import type { IssueReference } from '#scripts/epic/epic-reference'
import { epic_report, type EpicNextResult } from '#scripts/epic/epic-report'
import { epic_solo } from '#scripts/epic/epic-solo'
import { epic_triage } from '#scripts/epic/epic-triage'
import { issue_cite } from '#scripts/issue/issue-cite'
import {
	has_label_name,
	IN_PROGRESS_LABEL,
	PARKED_LABELS,
	RUN_SOLO_LABEL,
} from '#scripts/issue/issue-labels'
import { issue_pickup_refusal } from '#scripts/issue/issue-pickup-refusal'
import { backlog_plan_words, type PlanWords } from './backlog-plan-words'
import type { OutOfScopeRow } from './backlog-scope'

// The plan a person reads before a `backlogrun` starts.
//
// `backlog:next` answers the **next** question — which numbers may start now — and its report is
// shaped for the loop that consumes it. This renders the **whole** picture from the same classified
// pool: what may start in parallel, what is waiting and on which issue, what is waiting on a person,
// and what the backlog will not run at all. Rendering only: the classification is
// `backlog-next.ts`'s, so a plan can never promise an order the run does not take.

// Two spaces deeper than `epic_report`'s repository headings, so a child reads as sitting under one.
const ROW_INDENT_WIDTH = 4
const ROW_INDENT = ' '.repeat(ROW_INDENT_WIDTH)
// The English words, the table a context without its own `words` renders in.
const ENGLISH = backlog_plan_words.ENGLISH_PLAN_WORDS
const NOTHING = `${ROW_INDENT}${ENGLISH.nothing}`
// `epic_report`'s own words for the same condition, so the plan and the run name it identically.
const UNUSABLE_HEADING = 'The dependency graph is unusable, so there is no plan:'

// The repository the plan is written from, and the titles the pool does not carry. Passed together
// because every row needs both: a bare number is not a plan, and a child elsewhere has to be
// qualified or it names this repository's issue of that number.
interface PlanContext {
	repo: string
	titles: ReadonlyMap<number, string>
	// The open issues of this repository by number, or `undefined` when the listing was cut short and
	// absence from it therefore proves nothing.
	//
	// A `blocked_by` edge keeps a blocker that has since closed — `backlog-pool.ts`'s `to_child` drops
	// the node's state — so with a complete listing this is what tells a standing blocker from a
	// closed one. **With an incomplete one every blocker is named**, because the two errors are not
	// symmetric: naming a closed blocker sends a person to an issue that turns out to be done, while
	// dropping a standing one reports the child as merely next in line when the run will keep waiting.
	open_numbers: ReadonlySet<number> | undefined
	// The session language's words; absent renders English.
	words?: PlanWords
}

function words_of(context: PlanContext): PlanWords {
	return context.words ?? ENGLISH
}

// A child elsewhere is qualified, because a bare number would name *this* repository's issue of that
// number — a different issue. Takes the reference rather than the child, so
// a `blocked_by` edge is named by the same rule the child itself is. This repository's issue is cited:
// the plan is copied into a report verbatim, so the line it prints is the
// citation the report carries.
function cite_of(reference: IssueReference, repo: string, title: string | undefined): string {
	const number = String(reference.number)

	return reference.repo === repo
		? issue_cite.reference(repo, number, title)
		: issue_cite.plain_for('terminal', number, reference.repo)
}

function reference_of(reference: IssueReference, repo: string): string {
	return cite_of(reference, repo, undefined)
}

// A title is only known for this repository's issues — the open listing the titles come from is this
// repository's. A child elsewhere is still named, just without one.
function title_of(child: EpicChild, context: PlanContext): string | undefined {
	return child.repo === context.repo ? context.titles.get(child.number) : undefined
}

function join_row(reference: string, note: string): string {
	return note === '' ? `${ROW_INDENT}${reference}` : `${ROW_INDENT}${reference}  — ${note}`
}

// A `run:solo` child is marked beside its number, so a person reading the plan sees which issues
// `backlog:next` will start alone before the run starts.
const SOLO_MARK = `[${RUN_SOLO_LABEL}]`
// A child with neither `run:solo` nor `run:lane` is one `backlog:next` holds back until it is judged,
// so the plan says which ones before the run asks.
const UNTRIAGED_MARK = '[untriaged]'

function mark_of(child: EpicChild): string | undefined {
	if (epic_solo.is_solo(child)) return SOLO_MARK

	return epic_triage.is_triaged(child) ? undefined : UNTRIAGED_MARK
}

function marked_reference(child: EpicChild, repo: string, title?: string): string {
	const reference = cite_of(child, repo, title)
	const mark = mark_of(child)

	return mark === undefined ? reference : `${reference} ${mark}`
}

function row_of(child: EpicChild, context: PlanContext, note: string): string {
	return join_row(marked_reference(child, context.repo, title_of(child, context)), note)
}

// Why this one is not offered yet. The blocker numbers are the answer whenever there are any — that
// is the dependency the report has never shown — and the two label-free cases are told apart so
// "waiting" does not read as "blocked" for an issue that is simply next in line.
// A blocker is dropped only where it is *known* closed: this repository's, and absent from a listing
// that was read to the end. Anything else is named — another repository's Issue even once closed, since
// `epic_outside_blocker` holds the child until its release lands (joshuafolkken/kit#7695).
function is_standing(edge: IssueReference, context: PlanContext): boolean {
	if (context.open_numbers === undefined) return true

	return edge.repo !== context.repo || context.open_numbers.has(edge.number)
}

function open_blockers(child: EpicChild, context: PlanContext): Array<string> {
	return child.blocked_by
		.filter((edge) => is_standing(edge, context))
		.map((edge) => reference_of(edge, context.repo))
}

// The label is read before the edges, the order `epic_classify.local_category` already settles the
// same question in: a child a run already holds is withheld for that reason whatever else it
// declares, and saying it waits on an issue would send a person to the wrong place.
function waiting_note(child: EpicChild, context: PlanContext): string {
	const words = words_of(context)

	if (has_label_name(child.labels, IN_PROGRESS_LABEL)) return words.in_progress_note
	const blockers = open_blockers(child, context)

	if (blockers.length > 0) return `${words.waiting_on} ${blockers.join(', ')}`

	return words.past_offer_note
}

function section(heading: string, lines: ReadonlyArray<string>, nothing = ENGLISH.nothing): string {
	return [heading, ...(lines.length === 0 ? [`${ROW_INDENT}${nothing}`] : lines)].join('\n')
}

// The three child sections differ only in the note each row carries, so one function renders all of
// them and the note is what varies.
function child_lines(
	children: ReadonlyArray<EpicChild>,
	context: PlanContext,
	note: (child: EpicChild) => string,
): Array<string> {
	return children.map((child) => row_of(child, context, note(child)))
}

// The park labels a child carries, so its row says what the person is asked for, and the reason a
// label keeps it from the pickup (`issue-pickup-refusal.ts`).
function park_note(child: EpicChild, repo: string): string {
	const reference = epic_graph.format_reference(child, repo)
	const parked = [...PARKED_LABELS]
		.filter((label) => has_label_name(child.labels, label))
		.map((label) => `\`${label}\``)

	return [...parked, issue_pickup_refusal.reason_of(child.labels, reference) ?? []]
		.flat()
		.join(', ')
}

// A section whose rows say nothing beyond naming the issue: being under the heading is the whole
// statement.
function no_note(): string {
	return ''
}

// Grouped by repository, because a lane is per repository — so the grouping is the parallelism, not
// a presentational choice. The heading is `epic_report`'s own, checkout path included.
function ready_lines(result: EpicNextResult, context: PlanContext): Array<string> {
	return result.candidates.flatMap((bundle) => [
		epic_report.format_bundle_heading(bundle),
		...child_lines(bundle.children, context, no_note),
	])
}

function waiting_lines(children: ReadonlyArray<EpicChild>, context: PlanContext): Array<string> {
	return child_lines(children, context, function note(child: EpicChild): string {
		return waiting_note(child, context)
	})
}

function scope_lines(rows: ReadonlyArray<OutOfScopeRow>, repo: string): Array<string> {
	return rows.map((row) =>
		join_row(issue_cite.reference(repo, String(row.number), row.title), row.reason),
	)
}

// The classification could not be made, so every section below it would be rendered from buckets
// that mean nothing — and `build_result` empties only `candidates`, so an unusable graph would
// otherwise print as an ordinary plan with nothing ready. `backlog:next` answers `error` for this
// same pool, and a plan that read as normal beside it is exactly the disagreement this command
// promises cannot happen.
function format_unusable(result: EpicNextResult): string {
	const lines = result.anomalies.map((anomaly) => `${ROW_INDENT}${anomaly.message}`)

	return [UNUSABLE_HEADING, ...(lines.length === 0 ? [NOTHING] : lines)].join('\n')
}

// The named prefix a `backlogrun` runs, and whether `--only` stops it there. Carried together because
// the plan renders the same two facts the run acts on: which issues come first, and whether the pool
// fills the lanes they leave free.
interface NamedPlan {
	issues: ReadonlyArray<number>
	only: boolean
}

// The named issues are this repository's own, so they are cited against it and a title is looked up
// the same way the pool's rows are. The order is the invocation's — the priority free lanes take them
// in — never sorted.
function named_lines(named: ReadonlyArray<number>, context: PlanContext): Array<string> {
	return named.map((issue) =>
		join_row(issue_cite.reference(context.repo, String(issue), context.titles.get(issue)), ''),
	)
}

// The section leads the plan when the invocation named issues, and is absent otherwise — a bare
// `backlogrun` has no named prefix, so the plan opens on the pool as it always did. This is the
// non-`--only` prefix; `--only` renders its own whole plan in `format_only`.
function named_prefix(named: NamedPlan, context: PlanContext): Array<string> {
	if (named.issues.length === 0) return []
	const words = words_of(context)

	return [section(words.named_heading, named_lines(named.issues, context), words.nothing), '']
}

function title_line(context: PlanContext): string {
	return `${words_of(context).title} — ${context.repo}`
}

// `--only` runs the named list and stops, so its plan is the named section alone — the pool is not
// run, and rendering it would promise work `--only` excludes. The header still names the repository.
function format_only(named: NamedPlan, context: PlanContext): string {
	const words = words_of(context)

	return [
		title_line(context),
		'',
		section(words.only_named_heading, named_lines(named.issues, context), words.nothing),
	].join('\n')
}

// The four sections of the pool, in the order the run takes them.
function pool_sections(
	result: EpicNextResult,
	out_of_scope: ReadonlyArray<OutOfScopeRow>,
	context: PlanContext,
): Array<string> {
	const words = words_of(context)

	return [
		section(words.ready_heading, ready_lines(result, context), words.nothing),
		'',
		section(words.waiting_heading, waiting_lines(result.waiting, context), words.nothing),
		'',
		section(
			words.human_heading,
			child_lines(result.blocked_on_people, context, (child) => park_note(child, context.repo)),
			words.nothing,
		),
		'',
		section(words.scope_heading, scope_lines(out_of_scope, context.repo), words.nothing),
	]
}

function format_plan(
	result: EpicNextResult,
	out_of_scope: ReadonlyArray<OutOfScopeRow>,
	context: PlanContext,
	named: NamedPlan,
): string {
	if (result.verdict === 'error') return format_unusable(result)
	if (named.only) return format_only(named, context)

	return [
		title_line(context),
		'',
		...named_prefix(named, context),
		...pool_sections(result, out_of_scope, context),
	].join('\n')
}

const backlog_plan = {
	HUMAN_HEADING: ENGLISH.human_heading,
	IN_PROGRESS_NOTE: ENGLISH.in_progress_note,
	NAMED_HEADING: ENGLISH.named_heading,
	NOTHING,
	ONLY_NAMED_HEADING: ENGLISH.only_named_heading,
	PAST_OFFER_NOTE: ENGLISH.past_offer_note,
	READY_HEADING: ENGLISH.ready_heading,
	SCOPE_HEADING: ENGLISH.scope_heading,
	SOLO_MARK,
	UNTRIAGED_MARK,
	UNUSABLE_HEADING,
	WAITING_HEADING: ENGLISH.waiting_heading,
	format_plan,
	format_unusable,
	is_standing,
	marked_reference,
	row_of,
	section,
	waiting_note,
}

export { backlog_plan }
export type { NamedPlan, PlanContext }
