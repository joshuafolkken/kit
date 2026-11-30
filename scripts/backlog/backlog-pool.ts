import { auto_ok_author } from '#scripts/auto-ok/auto-ok-author'
import { auto_ok_cli } from '#scripts/auto-ok/auto-ok-cli'
import type { Classification } from '#scripts/epic/epic-classify'
import { epic_graph, type EpicChild, type GraphAnomaly } from '#scripts/epic/epic-graph'
import { epic_index } from '#scripts/epic/epic-index'
import { epic_issue } from '#scripts/epic/epic-issue'
import { epic_next_read, type SnapshotReads } from '#scripts/epic/epic-next-read'
import type { EpicView } from '#scripts/epic/epic-next-views'
import { epic_outside_blocker } from '#scripts/epic/epic-outside-blocker'
import type { OpenIssueData } from '#scripts/git/git-schemas'
import { git_next_issues } from '#scripts/issue/git-next-issues'
import {
	EPIC_LABEL,
	has_any_label,
	IN_PROGRESS_LABEL,
	PARKED_LABELS,
} from '#scripts/issue/issue-labels'
import { issue_pickup_refusal } from '#scripts/issue/issue-pickup-refusal'

// The candidate pool `josh backlog:next` answers from.
//
// Two sources feed one pool: the opted-in issues no epic tracks, and the children of the epics whose
// **root** carries `auto-ok`. Splitting them apart lives here so the command itself stays a list of
// steps, and so the two halves arrive as the one shape the verdict is decided from —
// `epic-classify.ts`'s `Classification`, which `epic-report.ts` then turns into the answer. Nothing
// here re-implements the dependency graph or the wave: the epic half arrives already classified by
// `epic:next`'s own pipeline, and this module only merges it with the standalone half.

const EPIC_LABELS: ReadonlySet<string> = new Set([EPIC_LABEL])
// The labels that put a withheld row in the "needs a person" bucket rather than the "waiting on
// time" one are the park labels (`PARKED_LABELS`). `already-done` and `run:stalled` belong with
// `needs-decision` because no amount of waiting moves them: the work is merged and the close is Tier C,
// or a mechanical cause has to be fixed, so a person is the only thing that resolves it.
// Read as `time`, it would be reported as something that resolves itself
// and nobody would ever be told to act on it.
const DECISION_LABELS: ReadonlySet<string> = PARKED_LABELS
const RUNNING_LABELS: ReadonlySet<string> = new Set([IN_PROGRESS_LABEL])

// What decides whether a standalone row is offered: the children an opted-in epic is going to offer
// instead, the ones the caller has named as done, and the repository the rows belong to.
//
// `tracked` is the narrowed set `epic_index.withheld_children` builds, not every child an epic
// tracks — the narrowing itself is defined there, once, for this half and
// `auto-ok:next` alike.
// Child number to every open epic whose task list names it — `epic_index.build_tracking_index`.
type TrackingIndex = ReadonlyMap<number, ReadonlyArray<number>>

// The part of the context that decides which rows the standalone half considers at all.
type ConsideredContext = Pick<StandaloneContext, 'tracked' | 'exclude' | 'repo'>

interface RepoContext {
	repo: string
}

interface StandaloneContext extends RepoContext {
	tracked: ReadonlyMap<number, number>
	exclude: ReadonlyArray<number>
	// Every issue this backlog may run. A row whose open blocker is outside it
	// waits on a person rather than on time, exactly as an epic child's does.
	running: ReadonlySet<string>
}

function is_epic_row(issue: OpenIssueData): boolean {
	return has_any_label(issue.labels, EPIC_LABELS)
}

// Whether a row is waiting on an open issue this backlog will never run. Only a blocker whose state
// was read counts: one with no state stays `time`, the fail-safe `auto_ok_cli.is_runnable` already
// applies to it.
function waits_outside(issue: OpenIssueData, running: ReadonlySet<string>, repo: string): boolean {
	return epic_issue
		.blocker_references_of(issue, repo)
		.some((blocker) => blocker.state === 'OPEN' && !running.has(epic_graph.blocker_key(blocker)))
}

// An issue whose author lacks write access waits on a person too: only they can vouch for its body.
// Its size never does: the lane splits it or keeps it one Issue (joshuafolkken/kit#7074). A label that
// refuses the pickup (`issue-pickup-refusal.ts`) waits on a person until one starts it; from then on
// the run they started is what finishes it.
function is_left_to_person(issue: OpenIssueData): boolean {
	const is_running = has_any_label(issue.labels, RUNNING_LABELS)

	return (
		has_any_label(issue.labels, DECISION_LABELS) ||
		(!is_running && issue_pickup_refusal.is_refused(issue.labels))
	)
}

function is_stuck(
	issue: OpenIssueData,
	running: ReadonlySet<string>,
	context: RepoContext,
): boolean {
	return (
		!auto_ok_author.is_author_trusted(issue) ||
		is_left_to_person(issue) ||
		waits_outside(issue, running, context.repo)
	)
}

function needs_person(issue: OpenIssueData, context: StandaloneContext): boolean {
	return is_stuck(issue, context.running, context)
}

// Each open epic's key, read off the tracking index — child number to the epics listing it.
function epic_keys_of(tracking: TrackingIndex, repo: string): ReadonlySet<string> {
	return new Set([...tracking.values()].flat().map((number) => epic_graph.key_of({ repo, number })))
}

// The set with every epic that tracks a member added, nested epics included.
// An epic is a container rather than work, so it is never run itself — but it closes once its children
// do, so a row blocked by it waits on time exactly when one of those children is in this run.
function with_tracking_epics(
	running: ReadonlySet<string>,
	tracking: TrackingIndex,
	repo: string,
): ReadonlySet<string> {
	const tracking_epics = [...tracking]
		.filter(([child]) => running.has(epic_graph.key_of({ repo, number: child })))
		.flatMap(([, epics]) => epics.map((number) => epic_graph.key_of({ repo, number })))
	const grown = new Set([...running, ...tracking_epics])

	return grown.size === running.size ? running : with_tracking_epics(grown, tracking, repo)
}

// The epics re-derived from the members alone, so an epic whose last running child was just taken out
// leaves with it rather than lingering from an earlier pass.
function rooted(
	running: ReadonlySet<string>,
	tracking: TrackingIndex,
	repo: string,
): ReadonlySet<string> {
	const epics = epic_keys_of(tracking, repo)
	const members = new Set([...running].filter((key) => !epics.has(key)))

	return with_tracking_epics(members, tracking, repo)
}

// The running set with every standalone row a person has to resolve taken out, repeated until a pass
// removes nothing — a row waiting on such a row waits on that person too, however long the chain.
function settle_standalone(
	running: ReadonlySet<string>,
	issues: ReadonlyArray<OpenIssueData>,
	context: RepoContext,
	tracking: TrackingIndex,
): ReadonlySet<string> {
	const settled = new Set(running)

	// An epic row is never a standalone row, so deleting its key here never happens; `rooted` decides it.
	for (const issue of issues) {
		if (is_stuck(issue, running, context)) {
			settled.delete(epic_graph.key_of({ repo: context.repo, number: issue.number }))
		}
	}

	const next = rooted(settled, tracking, context.repo)

	return next.size === running.size ? next : settle_standalone(next, issues, context, tracking)
}

// An opted-in row as the graph's node type. Both halves of the pool are then the same shape, so one
// classification covers all of them and the verdict is decided once rather than per source.
//
// `repo` stamps the row itself, never its blockers: issue numbers are unique per repository, so a
// blocker read bare resolves against the *reading* repository and names a different issue there.
// `epic_issue.blocker_references_of` is the epic side's own resolution —
// `repository_url` when the node names one, this repository only as the fallback an unqualified
// relation has always meant — and it is reused rather than repeated.
//
// The body rides along as an epic child's does, so a declared start time (`issue-not-before.ts`)
// reaches the classification and the board's waiting row for a standalone row too (#4014).
// The author rides along too, so an epic child taken from this row (`read_epics`) is judged as read.
function to_child(issue: OpenIssueData, repo: string): EpicChild {
	return {
		number: issue.number,
		repo,
		state: 'OPEN',
		labels: (issue.labels ?? []).map((label) => label.name),
		blocked_by: epic_issue.blocker_references_of(issue, repo),
		body: issue.body,
		author_association: issue.author_association,
		user: issue.user,
	}
}

function to_children(issues: ReadonlyArray<OpenIssueData>, repo: string): Array<EpicChild> {
	return issues.map((issue) => to_child(issue, repo))
}

// The epics whose `auto-ok` stands for their children — the opted-in roots and, transitively, every
// nested epic reached through their task lists.
//
// The roots come out of the opted-in listing itself: an epic that carries `auto-ok` is a row in that
// listing which also carries `epic`, so no second listing reads an epic's labels. From each root the
// closure follows the tracking index down into a nested epic and its own nested epics, so a person's
// one label on the root approves the whole subtree — exactly as typing `epicrun #<E>` approves every
// merge inside `#<E>`, however deep.
function opted_in_epics(
	issues: ReadonlyArray<OpenIssueData>,
	tracking: ReadonlyMap<number, ReadonlyArray<number>>,
): ReadonlyArray<number> {
	return [...epic_index.reachable_epic_numbers(tracking, issues)]
}

interface ListedPool {
	opted_in: { issues: ReadonlyArray<OpenIssueData> }
	tracking: { index: TrackingIndex }
	repo: string
}

// The opted-in epics, each child the listing returned taken from its row rather than read again — the
// listing asks the child read's fields (joshuafolkken/kit#6611).
async function read_epics(pool: ListedPool): Promise<SnapshotReads> {
	const { issues } = pool.opted_in
	const references = opted_in_epics(issues, pool.tracking.index).map((number) => ({ number }))
	const listed = new Map(to_children(issues, pool.repo).map((child) => [child.number, child]))

	return await epic_next_read.read_snapshots(references, pool.repo, { repo: pool.repo, listed })
}

// The rows that stand for themselves. An epic root is a container rather than work, so it is never a
// standalone candidate however it is labelled — `prioritize` drops it again below, and this keeps it
// out of the count as well.
function standalone_rows(issues: ReadonlyArray<OpenIssueData>): ReadonlyArray<OpenIssueData> {
	return issues.filter((issue) => !is_epic_row(issue))
}

// A row an **opted-in** epic tracks belongs to that epic's order and never to the standalone half —
// limited to the epics that are actually going to offer their children. Which rows those
// are is `epic_index.withheld_children`'s answer, not a second test made here. A row the caller
// excluded is out of the pool entirely rather than merely unoffered: it has just merged.
function is_considered(issue: OpenIssueData, context: ConsideredContext): boolean {
	return !context.tracked.has(issue.number) && !context.exclude.includes(issue.number)
}

// The standalone half, in the buckets the verdict is read from.
//
// The order is `git_next_issues.order`'s and not a second one — the same ranking the
// `🗒 Next issues` display and `auto-ok:next` already answer with, so the three cannot disagree about
// what comes next. Anything it withholds is still open work: `needs-decision` is waiting on a person,
// and everything else — a standing blocker, a run already in progress — resolves on its own and is
// waiting on time.
//
// **The display's cap is not applied here**. Cut at this point, a sixth
// runnable `run:solo` issue never reached the gate that holds back what is ranked below it, so the
// cap is applied after that gate instead (`backlog-rank.ts`). A row past it is still reported as
// waiting and offered by a later ask, so the backlog drains without it ever being lost.
function classify_standalone(
	issues: ReadonlyArray<OpenIssueData>,
	context: StandaloneContext,
): Classification {
	const considered = issues.filter((issue) => is_considered(issue, context))
	const runnable = git_next_issues.order(
		considered.filter((issue) => auto_ok_cli.is_runnable(issue, context.tracked, context.exclude)),
	)
	const offered = new Set(runnable.map((issue) => issue.number))
	const withheld = considered.filter((issue) => !offered.has(issue.number))

	return {
		runnable: to_children(runnable, context.repo),
		time: to_children(
			withheld.filter((issue) => !needs_person(issue, context)),
			context.repo,
		),
		human: to_children(
			withheld.filter((issue) => needs_person(issue, context)),
			context.repo,
		),
	}
}

// Every issue the backlog may run: each opted-in epic's children and the standalone rows.
// A child is opted in through its epic's `auto-ok` even where it carries none
// of its own, which is why the set is built from the graphs that were read rather than from labels. A
// standalone row a person has to resolve is left out, so a row waiting on it waits for that person too;
// an epic child in the same state is taken out by `epic_next_views.settle_views`. An open epic with a
// child in the set is in it too, so a row blocked by that epic waits rather than needs a person. A
// closed child is left out: it runs nothing, and kept in the set it would hold its epic there.
function running_set(
	graphs: ReadonlyArray<ReadonlyArray<EpicChild>>,
	issues: ReadonlyArray<OpenIssueData>,
	context: RepoContext,
	tracking: TrackingIndex,
): ReadonlySet<string> {
	const running = epic_outside_blocker.running_keys([
		...graphs.flat().filter((child) => child.state === 'OPEN'),
		...to_children(standalone_rows(issues), context.repo),
	])

	return settle_standalone(rooted(running, tracking, context.repo), issues, context, tracking)
}

// A cycle no single epic can see, because its links cross from one graph into another. Each epic's own
// cycle is already that epic's anomaly, and a loop among standalone rows alone has always left them
// waiting without stopping the backlog, so what is reported here is only what crossing a graph adds.
function cross_epic_cycles(
	graphs: ReadonlyArray<ReadonlyArray<EpicChild>>,
	standalone: ReadonlyArray<EpicChild>,
): Array<GraphAnomaly> {
	const within = new Set(
		[...graphs, standalone].flatMap((children) => epic_graph.find_stuck_children(children)),
	)
	// The loops already known are left out before the walk rather than filtered from its answer, so what
	// only sits downstream of one peels away instead of being named as a loop of its own.
	const union = [...epic_graph.index_children([...graphs.flat(), ...standalone]).values()]
	const stuck = epic_graph.find_stuck_children(
		union.filter((child) => !within.has(epic_graph.key_of(child))),
	)

	if (stuck.length === 0) return []

	return [
		{
			kind: 'cycle',
			message: `Dependency cycle across the backlog: ${stuck.join(', ')} can never start until a person breaks it`,
		},
	]
}

// Two epics can list the same child. `epic:next` answers about one epic at a time and never sees it;
// here the child would reach standard output twice, and a loop starting one run per line would start
// it twice. Keyed by repository and number, because two repositories legitimately have an issue of
// the same number.
function unique_children(children: ReadonlyArray<EpicChild>): Array<EpicChild> {
	const seen = new Set<string>()
	const unique: Array<EpicChild> = []

	for (const child of children) {
		if (seen.has(epic_graph.key_of(child))) continue
		seen.add(epic_graph.key_of(child))
		unique.push(child)
	}

	return unique
}

function without(children: ReadonlyArray<EpicChild>, taken: ReadonlySet<string>): Array<EpicChild> {
	return children.filter((child) => !taken.has(epic_graph.key_of(child)))
}

function keys_of(children: ReadonlyArray<EpicChild>): Set<string> {
	return new Set(children.map((child) => epic_graph.key_of(child)))
}

// The graphs with every untrusted child taken out before the running set is built from them, so a row
// blocked by one — standalone or in another epic — waits on a person rather than on time.
function trusted_graphs(
	graphs: ReadonlyArray<ReadonlyArray<EpicChild>>,
	untrusted: ReadonlySet<string>,
): Array<Array<EpicChild>> {
	return graphs.map((children) => without(children, untrusted))
}

function waits_on(child: EpicChild, held: ReadonlySet<string>): boolean {
	return child.blocked_by.some((blocker) => held.has(epic_graph.blocker_key(blocker)))
}

// The held keys and, however long the chain, every child waiting on one of them.
function with_dependants(
	children: ReadonlyArray<EpicChild>,
	held: ReadonlySet<string>,
): ReadonlySet<string> {
	const grown = new Set([...held, ...keys_of(children.filter((child) => waits_on(child, held)))])

	return grown.size === held.size ? held : with_dependants(children, grown)
}

// The epic half, already classified. `epic:next` decided each of these — the `blocked-by` graph, the
// wave, the anomalies — so this only flattens the per-repository bundles back into one list, in the
// order the epics' own task lists gave them.
//
// **Withholding wins across the buckets, not only within one.** Two epics can classify the same child
// differently — one tracks the blocker and calls it `time`, the other does not track it and calls it
// `runnable` — and a child offered on standard output while standard error lists it as waiting is
// work a loop would start against a dependency that is still standing. So `human` is settled first,
// `time` next, and `runnable` keeps only what neither claimed.
//
// `untrusted` names the children whose author lacks write access (`auto_ok_author.untrusted_child_keys`).
// Each waits on a person wherever `epic:next` put it, exactly as a standalone row's does in
// `needs_person`: only a person can vouch for its body (joshuafolkken/kit#4633). A sibling waiting on
// one waits on that person too — `epic:next` weighs a blocker in the same graph by its own category,
// never by the running set, so the untrusted child's absence from that set does not reach it.
function epic_classification(
	views: ReadonlyArray<EpicView>,
	untrusted: ReadonlySet<string>,
): Classification {
	const waiting = views.flatMap((view) => view.result.waiting)
	const offered = views.flatMap((view) =>
		view.result.candidates.flatMap((bundle) => bundle.children),
	)
	const held = with_dependants(waiting, untrusted)
	const human = unique_children([
		...views.flatMap((view) => view.result.blocked_on_people),
		...[...waiting, ...offered].filter((child) => held.has(epic_graph.key_of(child))),
	])
	const time = without(unique_children(waiting), keys_of(human))

	return {
		runnable: without(unique_children(offered), keys_of([...human, ...time])),
		time,
		human,
	}
}

// `--exclude` takes bare numbers, and a bare number names an issue of the repository the command is
// running in. A child elsewhere with the same number is a different issue, so the comparison carries
// the repository rather than the number alone.
function is_kept(child: EpicChild, exclude: ReadonlyArray<number>, repo: string): boolean {
	return child.repo !== repo || !exclude.includes(child.number)
}

// A child that merged moments ago still reads as open until GitHub applies `closes #N`, so an
// exclusion drops it from every bucket rather than only from the offer: left in `time`, it would
// answer `wait` for a backlog with nothing left to wait for.
function drop_excluded(
	classification: Classification,
	exclude: ReadonlyArray<number>,
	repo: string,
): Classification {
	return {
		runnable: classification.runnable.filter((child) => is_kept(child, exclude, repo)),
		time: classification.time.filter((child) => is_kept(child, exclude, repo)),
		human: classification.human.filter((child) => is_kept(child, exclude, repo)),
	}
}

// The epic half first, then the standalone half. An epic's children are work somebody has already
// planned and ordered, so finishing what is in flight comes before starting something new.
function merge_classifications(left: Classification, right: Classification): Classification {
	return {
		runnable: [...left.runnable, ...right.runnable],
		time: [...left.time, ...right.time],
		human: [...left.human, ...right.human],
	}
}

// The keys of the rows the standalone half considers — the rows the offer's cap bounds. An issue an
// opted-in epic tracks is that epic's child here, and never capped, exactly as before.
function standalone_keys(
	issues: ReadonlyArray<OpenIssueData>,
	context: ConsideredContext,
): ReadonlySet<string> {
	return keys_of(
		to_children(
			standalone_rows(issues).filter((issue) => is_considered(issue, context)),
			context.repo,
		),
	)
}

const backlog_pool = {
	classify_standalone,
	cross_epic_cycles,
	running_set,
	settle_standalone,
	standalone_keys,
	drop_excluded,
	epic_classification,
	merge_classifications,
	opted_in_epics,
	read_epics,
	standalone_rows,
	to_child,
	to_children,
	trusted_graphs,
}

export { backlog_pool }
export type { ConsideredContext, StandaloneContext, TrackingIndex }
