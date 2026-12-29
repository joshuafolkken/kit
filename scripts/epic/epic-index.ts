import { git_gh_command } from '#scripts/gh/git-gh-command'
import type { OpenIssueData, OpenListing } from '#scripts/git/git-schemas'
import { cutoff_of, type ScanCutoff } from '#scripts/git/listing-cutoff'
import { parse_json_array_or_undefined } from '#scripts/git/parse-json-array'
import { EPIC_LABEL, has_any_label } from '#scripts/issue/issue-labels'
import { issue_pickup_refusal } from '#scripts/issue/issue-pickup-refusal'
import { z } from 'zod'
import { epic_parse } from './epic-parse'

// Which epic tracks which issue — the one answer, in one place.
//
// `epic:bundle` asks it to keep an issue an epic already tracks
// from being recommended a second one. The `auto-ok` pickup needs the same answer for the opposite
// reason: an issue tracked by an epic that will offer it must run through that epic's order and
// never be picked up standalone. Two callers, one question, so the read and the index live here
// rather than in either command — a second copy would drift the first time the task-list shape
// moved. `withheld_children` below is where the *second* half of that answer lives: which of the
// tracked children the standalone half actually has to hold back.

const label_schema = z.object({ name: z.string() })
const epic_schema = z.object({
	number: z.number(),
	body: z.string().nullable(),
	labels: z.array(label_schema).optional(),
})

interface FetchedEpic {
	number: number
	body: string
	labels?: OpenIssueData['labels']
}

// Child number to every open epic listing it, and the open epics no pickup takes. The index keeps the
// refused epics, because a filing's publication step asks about any open epic.
interface EpicTracking {
	index: ReadonlyMap<number, ReadonlyArray<number>>
	refused?: ReadonlySet<number>
}

interface FetchedEpics {
	epics: Array<FetchedEpic>
	// The listing can be cut short. An epic past the cut is invisible, so an issue it tracks reads as
	// tracked by nothing — which is a duplicate epic for `epic:bundle` and an out-of-order run for the
	// `auto-ok` pickup. Both callers report it rather than answering as if the listing were complete.
	cutoff: ScanCutoff
}

// Which epics track each issue, from the epics' own task lists. **A child can be named by more than
// one**: a task list expresses at most one epic per row, and nothing stops
// two epics writing the same row — `epic_lane_offer.dedupe_pools` has handled exactly that collision
// on the `epic:next` side since it was written. So the tracking is recorded whole here, and each
// caller collapses it for its own question rather than losing the other epics at build time.
//
// A child a single epic lists twice repeats that epic's number, which neither caller distinguishes
// from listing it once.
function build_tracking_index(
	epics: ReadonlyArray<{ number: number; body: string }>,
): Map<number, ReadonlyArray<number>> {
	const index = new Map<number, ReadonlyArray<number>>()

	for (const epic of epics) {
		for (const child of epic_parse.parse_task_list_issue_numbers(epic.body)) {
			index.set(child, [...(index.get(child) ?? []), epic.number])
		}
	}

	return index
}

// Which *one* epic tracks each issue — `epic:bundle`'s question, which asks whether the issue is
// already in an epic and names it. The last epic to list the child wins, exactly as it did when this
// was built by a single `index.set` per row, so a collision answers as it always has.
function build_epic_index(
	epics: ReadonlyArray<{ number: number; body: string }>,
): Map<number, number> {
	const index = new Map<number, number>()

	for (const [child, tracked_by] of build_tracking_index(epics)) {
		const winner = tracked_by.at(-1)
		if (winner !== undefined) index.set(child, winner)
	}

	return index
}

// Which *one* open epic, opted in or not, lists each child: the first in listing order, so the
// sentence naming it is deterministic. A pending child's publication step asks whether any epic's task
// list reaches it, which `withheld_children` cannot answer (joshuafolkken/kit#8174).
function first_epics(index: ReadonlyMap<number, ReadonlyArray<number>>): Map<number, number> {
	const first = new Map<number, number>()

	for (const [child, tracked_by] of index) {
		const [epic] = tracked_by
		if (epic !== undefined) first.set(child, epic)
	}

	return first
}

const EPIC_LABELS: ReadonlySet<string> = new Set([EPIC_LABEL])

function is_refused({ labels }: Pick<FetchedEpic, 'labels'>): boolean {
	return issue_pickup_refusal.is_refused(labels)
}

// Which epics in the opted-in listing stand for their children. An epic that carries `auto-ok` is a
// row of that listing which also carries `epic`, so no second read of an epic's labels is made.
// A refused one stands for nothing: its label outranks its `auto-ok` (joshuafolkken/kit#9234).
function opted_in_epic_numbers(issues: ReadonlyArray<OpenIssueData>): ReadonlySet<number> {
	return new Set(
		issues
			.filter((issue) => has_any_label(issue.labels, EPIC_LABELS) && !is_refused(issue))
			.map((issue) => issue.number),
	)
}

// A nested epic need not carry `auto-ok`, so its labels come from the epics rather than the opted-in
// listing.
function build_tracking(epics: ReadonlyArray<FetchedEpic>): Required<EpicTracking> {
	return {
		index: build_tracking_index(epics),
		refused: new Set(epics.filter((epic) => is_refused(epic)).map((epic) => epic.number)),
	}
}

// The reverse of the tracking index — which children each epic lists, keyed by the epic. `index`
// answers child → its tracking epics; the closure walk below needs epic → its children, so the
// mapping is inverted once here rather than scanned per step.
function push_child(map: Map<number, Array<number>>, parent: number, child: number): void {
	map.set(parent, [...(map.get(parent) ?? []), child])
}

function invert_tracking({ index, refused }: EpicTracking): Map<number, Array<number>> {
	const children_of = new Map<number, Array<number>>()

	for (const [child, parents] of index) {
		const offering = parents.filter((parent) => refused?.has(parent) !== true)
		for (const parent of offering) push_child(children_of, parent, child)
	}

	return children_of
}

// An epic's children that are themselves epics — the only edges the closure walk follows. A child is
// an epic when it lists children of its own, so it is a key of the inverted index; a plain leaf child
// is never chased, and a childless nested epic has nothing to expand and drops out with no cost.
function child_epics_of(
	children_of: ReadonlyMap<number, ReadonlyArray<number>>,
	epic: number,
): ReadonlyArray<number> {
	return (children_of.get(epic) ?? []).filter((child) => children_of.has(child))
}

// Every epic an `auto-ok` root opts in — the root itself and, transitively, every nested epic reached
// through its task list and theirs in turn. A person puts `auto-ok` on a root
// to approve everything under it, and the direct-children-only reading stopped
// one level short: a grandchild fell out as "not opted in", though the same reasoning that admits the
// child admits it. So the root's approval is read down the whole subtree rather than one level of it.
//
// **Unlimited depth, and it terminates.** The epic graph is finite — every node is an open epic, capped
// at the listing limit — so no depth bound is needed to stop the walk; the `visited` set turns a cycle
// or a self-reference into a node already seen rather than an edge walked again, and an epic reachable
// through two roots is added once by that same set.
//
// A refused epic is not walked into, so nothing below it is offered through it.
function reachable_epic_numbers(
	tracking: EpicTracking,
	opted_in: ReadonlyArray<OpenIssueData>,
): ReadonlySet<number> {
	const children_of = invert_tracking(tracking)
	const visited = new Set<number>()
	const stack = [...opted_in_epic_numbers(opted_in)]

	while (stack.length > 0) {
		const epic = stack.pop()
		if (epic === undefined || visited.has(epic)) continue
		visited.add(epic)
		stack.push(...child_epics_of(children_of, epic).filter((child) => !visited.has(child)))
	}

	return visited
}

// **Which wins when an epic's declared order and a child's own `auto-ok` disagree — the single
// source**.
//
// The epic wins wherever the epic is actually going to offer the child, and only there. So the
// standalone half withholds a tracked child when the epic tracking it carries `auto-ok`: that epic's
// `blocked-by` graph sequences its children, and offering the child standalone as well would both
// skip that order and hand the same issue over twice.
//
// It withholds nothing when the tracking epic is **not** opted in. The standalone route keeps the
// order: `auto_ok_cli.is_runnable` refuses a candidate whose `blockedBy` is still open, and
// `josh epic --ordered` records an epic's declared order as exactly those native relations. Withholding
// that child too would leave a person's `auto-ok` on it silently inert — no path would offer it at
// all, because the epic side never reads an epic that did not opt in.
// **It answers with the epic, not merely with membership**, because the withholding and the sentence
// `backlog:plan` prints about it have to come from one answer. Handing the scope layer the whole
// index instead would let it name an epic that was not withholding anything.
//
// **Any one opted-in epic withholds the child**. It reads the whole tracking
// rather than one collapsed winner because the two are not the same answer when two epics name the
// same child: collapsed, an opted-in epic that merely came earlier in the listing is gone, the child
// reads as tracked by nobody who would offer it, and the standalone half hands it over while the
// opted-in epic hands it over too. The epic named as the reason is the first opted-in one in listing
// order — any of them is withholding it, and picking by position keeps the sentence deterministic.
//
// **The opted-in set is the transitive closure, not one level of it**. A
// child of a nested epic is withheld from the standalone half exactly when that nested epic is one the
// backlog is going to offer — which, since the closure reaches it, it now is. Withholding only the
// direct roots' children here would leave a nested epic's child offered both through the epic and
// standalone, the double-offer this whole rule exists to prevent.
function withheld_children(
	tracking: EpicTracking,
	opted_in: ReadonlyArray<OpenIssueData>,
): ReadonlyMap<number, number> {
	const epics = reachable_epic_numbers(tracking, opted_in)
	const withheld = new Map<number, number>()

	for (const [child, tracked_by] of tracking.index) {
		const epic = tracked_by.find((candidate) => epics.has(candidate))
		if (epic !== undefined) withheld.set(child, epic)
	}

	return withheld
}

type EpicRow = Pick<OpenIssueData, 'number' | 'labels'> & {
	body?: z.infer<typeof epic_schema>['body'] | undefined
}

function to_epic({ number, body, labels }: EpicRow): FetchedEpic {
	return { number, body: body ?? '', ...(labels && { labels }) }
}

// The epics currently open, so an issue can be matched to the one already tracking it.
//
// A failed read is reported rather than treated as "there are no epics": without the list, every
// tracked child reads as untracked, and both callers then act confidently on an answer built from a
// response nobody parsed.
async function fetch_epics(limit: number): Promise<FetchedEpics | undefined> {
	const { json, is_capped } = await git_gh_command.issue_list_by_label(EPIC_LABEL, limit)
	if (json === undefined) return undefined
	// Not `parse_json_array_safe`: it answers `[]` for a response that is not JSON at all, which is
	// indistinguishable from "no epics are open" — the silent absence this whole rule is about.
	const rows = parse_json_array_or_undefined(json, epic_schema)
	if (rows === undefined) return undefined

	return {
		cutoff: cutoff_of(rows.length, limit, is_capped),
		epics: rows.map((row) => to_epic(row)),
	}
}

// The open epics drawn from a listing of every open issue already read, so a plan read pays one listing
// rather than a second, label-filtered one (joshuafolkken/kit#8220). Both listings are open-only and
// newest-first, so a whole listing holds the same epics in the same order. `undefined` when the listing
// was cut or a row came without its labels or body: an epic past the cut, unlabelled, or with no task
// list read, would read as absent or as tracking nothing.
function is_whole(listing: OpenListing, limit: number): boolean {
	if (cutoff_of(listing.rows.length, limit, listing.is_capped) !== 'none') return false

	return listing.rows.every((row) => row.labels !== undefined && row.body !== undefined)
}

function epics_of_listing(listing: OpenListing, limit: number): FetchedEpics | undefined {
	if (!is_whole(listing, limit)) return undefined
	const rows = listing.rows.filter((row) => has_any_label(row.labels, EPIC_LABELS))

	return {
		cutoff: 'none',
		epics: rows.map((row) => to_epic(row)),
	}
}

const epic_index = {
	build_epic_index,
	build_tracking,
	build_tracking_index,
	epics_of_listing,
	fetch_epics,
	first_epics,
	reachable_epic_numbers,
	withheld_children,
}

export { epic_index, epic_schema }
export type { EpicTracking, FetchedEpics }
