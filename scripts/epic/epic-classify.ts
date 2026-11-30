import { has_label_name, has_parked_label, IN_PROGRESS_LABEL } from '#scripts/issue/issue-labels'
import { issue_not_before } from '#scripts/issue/issue-not-before'
import { issue_pickup_refusal } from '#scripts/issue/issue-pickup-refusal'
import { issue_publication_state } from '#scripts/issue/issue-publication-state'
import { epic_graph, type EpicChild, type IssueReference } from './epic-graph'
import { epic_nested } from './epic-nested'
import {
	epic_outside_blocker,
	type DependencyVerdict,
	type OutsideNotice,
	type ResolveDependency,
} from './epic-outside-blocker'

// Sorting an epic's open children into what a caller should do about them.
//
// The categories are decided by *whether waiting helps*, never by which label a child carries. The
// difference is not academic: the moment kit's child closes and app-kit's child is waiting for the
// release to publish, there is no runnable child, nothing carries `in-progress` (kit's child is
// closed) and nothing carries `needs-decision` (nothing was parked). A label-based reading sees
// "nothing running, nothing parked" and stops — in the one situation where it should wait.

// What a caller does with a child: run it, wait for it, or stop and report it.
type ChildCategory = 'runnable' | 'time' | 'human' | 'done'

// `DependencyVerdict` and `ResolveDependency` live in `epic-outside-blocker.ts`, which weighs a
// blocker no graph tracks with the same resolver, and are re-exported below.

interface Classification {
	runnable: ReadonlyArray<EpicChild>
	time: ReadonlyArray<EpicChild>
	human: ReadonlyArray<EpicChild>
}

interface ClassifyOptions {
	resolve?: ResolveDependency | undefined
	running?: ReadonlySet<string> | undefined
}

const CLOSED = 'CLOSED'

// The default resolver: a closed blocker is resolved, anything else defers to the blocker itself.
function resolve_by_state(blocker: EpicChild): DependencyVerdict {
	return blocker.state === CLOSED ? 'resolved' : 'inherit'
}

// Case-insensitive, through the shared comparison rather than `Array.includes`. GitHub keeps the
// casing a label was created with and treats `Epic` and `epic` as one label, so a repository that
// predates these scripts can answer with either spelling — and a child read by eye against the
// lowercase string is one this classification never sees (`scripts/issue/issue-labels.ts`).
function has_label(child: EpicChild, label: string): boolean {
	return has_label_name(child.labels, label)
}

// The park labels (`PARKED_LABELS`) put a child in `human` on their own. `needs-decision` waits for an
// answer nobody has given; `already-done` has its answer — the work is merged, and the close that is
// left is Tier C and so a person's; `run:stalled` waits on a person fixing a mechanical cause. None is
// resolved by waiting, which is what separates them from `in-progress` below.
function has_human_label(child: EpicChild): boolean {
	return has_parked_label(child.labels)
}

// A child someone else's session is finishing, or one held until its declared start time
// (joshuafolkken/kit#4007). Either way waiting resolves it.
function is_waiting(child: EpicChild): boolean {
	return (
		issue_publication_state.is_pending(child.body) ||
		has_label(child, IN_PROGRESS_LABEL) ||
		!issue_not_before.is_due(child.body)
	)
}

function refused_category(child: EpicChild): ChildCategory | undefined {
	return issue_pickup_refusal.label_of(child.labels) === undefined ? undefined : 'human'
}

// What a child is before its dependencies are considered. A parked child is `human` whatever blocks
// it, and a child already being worked on is `time` — someone else's session will finish it.
//
// **A child that is itself an epic is `human`**. An epic is not a unit of
// work, so a run handed one has nothing to implement; before this the row fell straight through to
// `from_blockers`, which mints `runnable` for anything unblocked, and `epicrun` passed the epic to
// `fullrun` as an ordinary issue. `human` rather than `time` because no amount of waiting turns an
// epic into work: a person has to flatten the row or restructure the epics, and meta-epic support is
// frozen. What the question is — and, just as importantly, what it is not —
// is `epic-nested.ts`, which the audit asks the same way.
//
// **A child whose label refuses the pickup is `human`, unless its run is already going**: a person
// starts it (`issue-pickup-refusal.ts`), and one they started finishes by itself.
function local_category(child: EpicChild): ChildCategory | undefined {
	if (child.state === CLOSED) return 'done'
	if (epic_nested.is_nested_epic(child) || has_human_label(child)) return 'human'
	if (is_waiting(child)) return 'time'

	return refused_category(child)
}

// A blocker's category, as it applies to whatever it blocks. A blocker that is runnable or already
// done is one that waiting resolves, so it reads as `time` for the child behind it.
function inherited_category(blocker_category: ChildCategory): ChildCategory {
	return blocker_category === 'human' ? 'human' : 'time'
}

// What one dependency contributes: nothing when resolved, otherwise the category it forces.
function dependency_category(
	verdict: DependencyVerdict,
	blocker_category: ChildCategory,
): ChildCategory | undefined {
	if (verdict === 'resolved') return undefined
	if (verdict === 'inherit') return inherited_category(blocker_category)

	return verdict
}

// The context one classification pass carries: the graph, the resolver, and the answers so far.
interface ClassifyContext {
	index: ReadonlyMap<string, EpicChild>
	resolve: ResolveDependency
	// Keyed by identity — repository plus number — because two children of one epic can share a
	// number across repositories.
	memo: Map<string, ChildCategory>
	// Every issue this invocation may run, keyed like `index`. A blocker
	// outside `index` waits when it is in here and goes to a person when it is not.
	running: ReadonlySet<string>
}

// Announced once per invocation rather than once per pass. One `epic:next --repo` classifies the same
// children several times — the report, the candidate confirmation, and once per candidate it withholds
// — so an unguarded warning said the same thing up to four times, in two wordings.
const reported = new Set<string>()

// Discard what has been announced. Called once per command invocation, beside
// `epic_cross_repo.reset_publish_cache`, for the same reason: a long-lived process must not go quiet
// about a relation it is still ignoring.
function reset_reported(): void {
	reported.clear()
}

// Silenced for a process that draws the withheld blocker itself: `run:board` leads its row with 🙋
// (joshuafolkken/kit#4292), so the notice would only scribble over the board.
const silence = { is_muted: false }

function mute_notices(): void {
	silence.is_muted = true
}

function report_notice(notice: OutsideNotice): void {
	if (silence.is_muted || reported.has(notice.key)) return

	reported.add(notice.key)
	console.warn(notice.message)
}

// A blocker no graph in this invocation tracks. It is weighed rather than announced and dropped, which
// would offer a child waiting on another epic's open issue as runnable; what could not be decided is
// still said out loud.
function outside_category(
	child: EpicChild,
	reference: IssueReference,
	context: ClassifyContext,
): ChildCategory | undefined {
	const answer = epic_outside_blocker.outside_category(
		child,
		reference,
		context.resolve,
		context.running,
	)

	if (answer.notice !== undefined) report_notice(answer.notice)

	return answer.category
}

// Said out loud because the report cannot say it: a withheld epic prints as a bare `#N` under
// "Waiting on a person", which is true of a parked issue and of an epic alike, and the two need
// entirely different things done to them.
function report_nested_epic(child: EpicChild): void {
	const line = `epic:${epic_graph.key_of(child)}`
	if (reported.has(line)) return

	reported.add(line)
	console.warn(
		`⚠ ${epic_graph.key_of(child)} is itself an epic — a run cannot implement one, ` +
			'so it is withheld rather than offered',
	)
}

// Announced once per classification pass, deduplicated by `reported` like every other notice here.
// Closed children are skipped: a finished epic is the part of the graph nobody has to act on.
function report_nested_epics(children: ReadonlyArray<EpicChild>): void {
	for (const child of children) {
		if (child.state !== CLOSED && epic_nested.is_nested_epic(child)) report_nested_epic(child)
	}
}

// What one recorded relation contributes. A blocker inside the epic is resolved through the caller's
// resolver; one outside it is weighed against what this invocation runs.
function relation_category(
	child: EpicChild,
	blocker_reference: IssueReference,
	context: ClassifyContext,
): ChildCategory | undefined {
	const blocker = context.index.get(epic_graph.blocker_key(blocker_reference))

	if (blocker === undefined) return outside_category(child, blocker_reference, context)

	return dependency_category(
		context.resolve(blocker, child),
		context.memo.get(epic_graph.key_of(blocker)) ?? 'time',
	)
}

// The categories every blocker inside the epic forces on `child`. Reads the memo rather than
// recursing: the loop below categorizes in dependency order, so every blocker already has an answer.
function blocker_categories(child: EpicChild, context: ClassifyContext): Array<ChildCategory> {
	return child.blocked_by
		.map((blocker) => relation_category(child, blocker, context))
		.filter((category): category is ChildCategory => category !== undefined)
}

// The category the blockers add up to. `human` wins over `time`: a child waiting on both a parked
// blocker and a running one cannot proceed on time alone, and calling it merely waiting would have
// a caller wait for something only a person can release.
function from_blockers(categories: ReadonlyArray<ChildCategory>): ChildCategory {
	if (categories.includes('human')) return 'human'

	return categories.length > 0 ? 'time' : 'runnable'
}

function compute_category(child: EpicChild, context: ClassifyContext): ChildCategory {
	return local_category(child) ?? from_blockers(blocker_categories(child, context))
}

// Whether every blocker of `node` inside the epic already has a category.
function is_ready(node: string, context: ClassifyContext): boolean {
	return epic_graph
		.blockers_of(context.index, node)
		.every((blocker) => !context.index.has(blocker) || context.memo.has(blocker))
}

// Categorize in dependency order by peeling, the same way the cycle check does. Iterative on
// purpose: the recursive form is a mutually recursive pair, and a cycle would make it never return.
function fill_memo(children: ReadonlyArray<EpicChild>, context: ClassifyContext): void {
	const pending = new Set(children.map((child) => epic_graph.key_of(child)))

	function peel(): number {
		const ready = [...pending].filter((node) => is_ready(node, context))

		for (const node of ready) {
			const child = context.index.get(node)

			if (child !== undefined) context.memo.set(node, compute_category(child, context))
			pending.delete(node)
		}

		return ready.length
	}

	while (peel() > 0) {
		/* keep going until a pass categorizes nothing */
	}

	// Only a cycle leaves anything here, and `find_anomalies` rejects one before this runs. Marking
	// the remainder as waiting rather than dropping it keeps the buckets accounting for every child.
	for (const node of pending) context.memo.set(node, 'time')
}

// Every open child, sorted. Closed children are simply absent — they are the part of the epic that
// is finished, and a caller has nothing to do with them.
//
// `running` defaults to these children alone, which is one epic's answer; a caller that runs several
// graphs, or a backlog, passes the whole set so a blocker in another of them waits rather than stops.
function new_context(
	children: ReadonlyArray<EpicChild>,
	options: ClassifyOptions,
): ClassifyContext {
	return {
		index: epic_graph.index_children(children),
		resolve: options.resolve ?? resolve_by_state,
		memo: new Map<string, ChildCategory>(),
		running: options.running ?? epic_outside_blocker.running_keys(children),
	}
}

function classify_children(
	children: ReadonlyArray<EpicChild>,
	options: ClassifyOptions = {},
): Classification {
	const context = new_context(children, options)
	const buckets: Record<'runnable' | 'time' | 'human', Array<EpicChild>> = {
		runnable: [],
		time: [],
		human: [],
	}

	fill_memo(children, context)
	report_nested_epics(children)

	for (const child of children) {
		const category = context.memo.get(epic_graph.key_of(child)) ?? 'time'

		if (category !== 'done') buckets[category].push(child)
	}

	return buckets
}

const epic_classify = {
	resolve_by_state,
	mute_notices,
	reset_reported,
	local_category,
	classify_children,
}

export type { Classification, ChildCategory }
export { epic_classify }

export { type DependencyVerdict, type ResolveDependency } from './epic-outside-blocker'
