import { auto_ok_fixture } from '#scripts/auto-ok/auto-ok-fixture'
import { repo_discovery } from '#scripts/discovery/repo-discovery'
import { epic_child_source } from '#scripts/epic/epic-child-source'
import { epic_schema } from '#scripts/epic/epic-index'
import { epic_solo_stale } from '#scripts/epic/epic-solo-stale'
import { gh_permission_cache } from '#scripts/gh/gh-permission-cache'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { git_gh_issue_batch_graphql } from '#scripts/gh/git-gh-issue-batch-graphql'
import { listing_outcome } from '#scripts/gh/git-gh-issue-list-fixture'
import type { IssueRead } from '#scripts/gh/git-gh-issue-read'
import type { OpenIssueData } from '#scripts/git/git-schemas'
import { parse_json_array_or_undefined } from '#scripts/git/parse-json-array'
import { git_stash } from '#scripts/git/stash/git-stash'
import { defect_rate, type DefectRate } from '#scripts/issue/defect-rate'
import { defect_rate_cli } from '#scripts/issue/defect-rate-cli'
import { issue_cite } from '#scripts/issue/issue-cite'
import {
	BUG_LABEL,
	INTERRUPT_ROUTE_LABEL,
	NOT_BEFORE_LABEL,
	RUN_LANE_LABEL,
	RUN_SOLO_LABEL,
} from '#scripts/issue/issue-labels'
import { shared_cache_fixture } from '#scripts/josh/shared-cache-fixture'
import { lane_await } from '#scripts/lane/lane-await'
import type { ImplementRate } from '#scripts/lane/lane-implement-rate'
import { lane_net_read } from '#scripts/lane/lane-net-read'
import { lane_registry } from '#scripts/lane/lane-registry'
import type { SizeRatios } from '#scripts/lane/lane-size-stats'
import { onTestFinished, vi } from 'vitest'
import { backlog_resume_reads } from './backlog-resume-reads'

// One description of a backlog, stubbed across every read `josh backlog:next` makes.
//
// The command asks GitHub five different questions — the opted-in listing, the epic listing, each
// epic's body, each child's state, and this repository's name — and a case that stubbed them one at
// a time would say more about the stubbing than about the answer. Describing the backlog once and
// deriving all five keeps a case readable and keeps the epic body and the epic listing from
// disagreeing about the same epic.

const REPO = 'joshuafolkken/kit'
const CHECKOUT_PATH = '/checkouts/kit'
const NO_LANE_ROOT = '/checkouts/.kit-lanes-absent'
const OWNER_ASSOCIATION = 'OWNER'

// GitHub answering normally, which is the sixth question the command asks — and the only one that is
// asked of the network rather than of a stub, so leaving it out would let a case that reaches the
// `error` verdict spawn a real `gh`. A case about the transport overrides it.
const REACHABLE_STATUS = 200

interface ChildInput {
	number: number
	state?: string
	labels?: ReadonlyArray<string>
	blocked_by?: ReadonlyArray<number>
	// The body the ranking's defect key and the mechanism deferral classify the child by.
	body?: string
	// Who filed the child. Left out, the owner did, so the author-trust check asks no network.
	author_association?: string
}

interface EpicInput {
	number: number
	children: ReadonlyArray<number>
	// Task-list rows naming a child in another repository, written `owner/repo#N`. They are not part
	// of the bare-number task list, so the epic index does not see them — which is what GitHub's own
	// reading does too.
	external?: ReadonlyArray<string>
}

interface BacklogInput {
	stashed?: ReadonlyArray<number>
	paused?: ReadonlyArray<number>
	open_pr?: ReadonlyArray<number>
	// The rows the `auto-ok` listing answers with — an epic root among them is what opts its children in.
	opted_in?: ReadonlyArray<OpenIssueData>
	// The open epics, whatever their labels: this is the listing that says which issues an epic tracks.
	epics?: ReadonlyArray<EpicInput>
	// The children a fetch can read. One left out is a child that could not be read.
	children?: ReadonlyArray<ChildInput>
	// The measured defect rate. Left out, the rate is at the baseline, so the order is the graph's own.
	defect_rate?: DefectRate
	// A measurement that could not be read at all.
	is_rate_unreadable?: boolean
	// The measured implement rate `issue:file` projects a size by. Left out, none is measured.
	implement_rate?: ImplementRate
	growth?: SizeRatios
	// The repository's open `in-progress` issues, which the `run:solo` gate reads on a `run` answer.
	// Left out, nothing is running.
	in_progress?: ReadonlyArray<OpenIssueData>
	// The open `route:interrupt` issues, opted in or not. Left out, none is open.
	interrupts?: ReadonlyArray<OpenIssueData>
	// The open `run:solo` issues, which hold the gate while one carries a park label (#7855).
	solo?: ReadonlyArray<OpenIssueData>
	// The open issues carrying `not-before`, whether opted in or not. Left out, none does.
	not_before?: ReadonlyArray<{ number: number; body?: string }>
	// The `in-progress` holders no process is running for, each with a lane on this machine — a stale
	// label. Left out, every holder is running.
	stale?: ReadonlyArray<number>
	// The issues left without `run:solo` or `run:lane`. Every other child and
	// opted-in row is given `run:lane` unless it carries `run:solo`, so a case about something else is
	// not answered `triage`.
	untriaged?: ReadonlyArray<number>
}

const AT_BASELINE: DefectRate = {
	days: defect_rate.DEFAULT_WINDOW_DAYS,
	since: '2026-11-09',
	defects: 126,
	enhancements: 100,
	is_capped: false,
}

// An untriaged issue is a `bug` naming a verification-gate path, the one kind
// `backlog_auto_triage` leaves for the judgment rather than labelling `run:lane` itself.
const UNTRIAGED_BODY = 'Breaks `scripts/gate/`.'

// The labels an issue is read with: `run:lane` added where the case left it judged.
function triaged_labels(
	number: number,
	labels: ReadonlyArray<string>,
	untriaged: ReadonlyArray<number>,
): ReadonlyArray<string> {
	if (untriaged.includes(number)) return [...labels, BUG_LABEL]
	if (labels.includes(RUN_SOLO_LABEL)) return labels

	return [...labels, RUN_LANE_LABEL]
}

function triaged_body(
	number: number,
	body: string | undefined,
	untriaged: ReadonlyArray<number>,
): string | undefined {
	return untriaged.includes(number) ? (body ?? UNTRIAGED_BODY) : body
}

function triaged_row(row: OpenIssueData, untriaged: ReadonlyArray<number>): OpenIssueData {
	const names = triaged_labels(
		row.number,
		(row.labels ?? []).map((label) => label.name),
		untriaged,
	)
	const labels = names.map((name) => ({ name }))
	const body = triaged_body(row.number, row.body, untriaged)

	// Filed by the owner unless the case says otherwise, so the pickup's trust check asks no network.
	return { author_association: OWNER_ASSOCIATION, ...row, labels, body }
}

// The shape a `number,state,labels,blockedBy,body` read answers with — `blockedBy` is a connection
// rather than a bare array, exactly as `epic-fetch.test.ts` records.
function child_labels(
	input: ChildInput,
	untriaged: ReadonlyArray<number>,
): ReadonlyArray<{ name: string }> {
	return triaged_labels(input.number, input.labels ?? [], untriaged).map((name) => ({ name }))
}

function blocked_by_of(input: ChildInput): {
	nodes: Array<{ number: number }>
	totalCount: number
} {
	const blockers = input.blocked_by ?? []

	return { nodes: blockers.map((number) => ({ number })), totalCount: blockers.length }
}

function gh_child(input: ChildInput, untriaged: ReadonlyArray<number> = []): string {
	return JSON.stringify({
		number: input.number,
		state: input.state ?? 'OPEN',
		labels: child_labels(input, untriaged),
		body: triaged_body(input.number, input.body, untriaged),
		author_association: input.author_association ?? OWNER_ASSOCIATION,
		blockedBy: blocked_by_of(input),
	})
}

// The epic bodies, read back out of the listing the fixture already built, so a body a case reads
// through `issue_get_body` and the task list the epic index parses are the same text.
function epic_bodies(epics: ReadonlyArray<EpicInput>): Map<string, string> {
	const rows = parse_json_array_or_undefined(auto_ok_fixture.epic_listing(epics), epic_schema) ?? []

	const external = new Map(epics.map((epic) => [epic.number, epic.external ?? []]))

	return new Map(
		rows.map((row) => [
			String(row.number),
			[row.body ?? '', ...(external.get(row.number) ?? []).map((row_text) => `- [ ] ${row_text}`)]
				.filter((line) => line !== '')
				.join('\n'),
		]),
	)
}

// A child the fixture has text for, or a read that failed permanently — the two states the
// unclassified read expressed as a string and `undefined`. A case that wants
// the transport failure builds its own `unreachable` read instead.
function to_child_read(json: string | undefined): IssueRead {
	if (json === undefined) return { kind: 'unreadable', reason: 'rejected', status: 403 }

	return { kind: 'read', json }
}

function child_texts(
	children: ReadonlyArray<ChildInput>,
	untriaged: ReadonlyArray<number>,
): Map<string, string> {
	return new Map(children.map((child) => [String(child.number), gh_child(child, untriaged)]))
}

// Where this checkout is, who it is, and that GitHub is answering — the three the backlog itself
// says nothing about.
function stub_environment(): void {
	// The checkout map `epic_report` fills `RepoCandidates.path` from. Stubbed with a real entry so a
	// case can tell "this repository has no checkout here" — which would be a misreport — apart from
	// the map simply being empty.
	vi.spyOn(repo_discovery, 'discover_repositories').mockReturnValue(
		new Map([[REPO, CHECKOUT_PATH]]),
	)
	vi.spyOn(git_gh_command, 'repo_get_name_with_owner').mockResolvedValue(REPO)
	vi.spyOn(git_gh_exec, 'exec_gh_api_status').mockResolvedValue(REACHABLE_STATUS)
	// The children's batched GraphQL read answers nothing, so every child comes from the REST stub.
	vi.spyOn(git_gh_issue_batch_graphql, 'read_many').mockResolvedValue(
		git_gh_issue_batch_graphql.empty_batch(),
	)
	// The closed children and the write roles a scan keeps for the next one, held per test so no case
	// answers from another's record or the machine's own.
	onTestFinished(
		shared_cache_fixture.isolate_shared_cache(
			epic_child_source.CLOSED_CACHE,
			gh_permission_cache.WRITERS_CACHE,
		),
	)
}

// The two reads the mechanism deferral adds: the rate, and, above the baseline, each candidate's body
// the listing did not carry — beside the implement
// rate the size note projects by.
function stub_defect_priority(input: BacklogInput): void {
	const bodies = new Map((input.children ?? []).map((child) => [String(child.number), child.body]))
	const measured =
		input.is_rate_unreadable === true ? undefined : (input.defect_rate ?? AT_BASELINE)

	vi.spyOn(defect_rate_cli, 'measure_window').mockResolvedValue(measured)
	vi.spyOn(lane_net_read, 'measurements').mockResolvedValue({
		implement_rate: input.implement_rate,
		growth: input.growth ?? {},
	})
	vi.spyOn(git_gh_command, 'issue_get_body').mockImplementation(async (number) =>
		bodies.get(number),
	)
}

// The per-repository listing: the open interrupts, the open `run:solo` issues, or the `in-progress`
// holders.
function in_repo_rows(input: BacklogInput, label: string): ReadonlyArray<OpenIssueData> {
	const listed = new Map([
		[INTERRUPT_ROUTE_LABEL, input.interrupts],
		[RUN_SOLO_LABEL, input.solo],
	])
	const rows = listed.has(label) ? listed.get(label) : input.in_progress

	return rows ?? []
}

// The three label listings: the opted-in rows, the epics, and the `in-progress` holders the
// `run:solo` gate reads.
function stub_listings(input: BacklogInput, epics: ReadonlyArray<EpicInput>): void {
	const untriaged = input.untriaged ?? []
	const rows = (input.opted_in ?? []).map((row) => triaged_row(row, untriaged))

	vi.spyOn(git_gh_command, 'issue_list_by_label_summary').mockResolvedValue(
		listing_outcome(JSON.stringify(rows)),
	)
	vi.spyOn(git_gh_command, 'issue_list_by_label').mockImplementation(async (label) =>
		listing_outcome(
			label === NOT_BEFORE_LABEL
				? JSON.stringify(input.not_before ?? [])
				: auto_ok_fixture.epic_listing(epics),
		),
	)
	vi.spyOn(git_gh_command, 'issue_list_by_label_in_repo').mockImplementation(async (label) =>
		listing_outcome(JSON.stringify(in_repo_rows(input, label))),
	)

	const stale = new Set((input.stale ?? []).map(String))

	vi.spyOn(lane_await, 'is_process_running_default').mockImplementation(
		(child) => !stale.has(child),
	)
	vi.spyOn(epic_solo_stale.io, 'local_lanes').mockResolvedValue(stale)
	vi.spyOn(epic_solo_stale.io, 'settle').mockResolvedValue()
	// No open lane holds a parked issue's paths (`backlog-gate-scope.ts` `parked_holders`).
	vi.spyOn(lane_registry, 'lane_root_directory').mockResolvedValue(NO_LANE_ROOT)
}

function stub_resumable(input: BacklogInput): void {
	const paused = new Set((input.paused ?? []).map(String))

	vi.spyOn(backlog_resume_reads, 'paused_issues').mockImplementation(
		async (issues) => new Set(issues.filter((issue) => paused.has(issue))),
	)
	vi.spyOn(backlog_resume_reads, 'open_pr_issues').mockResolvedValue(
		new Set((input.open_pr ?? []).map(String)),
	)
	vi.spyOn(git_stash, 'list').mockResolvedValue(
		(input.stashed ?? []).map((number) => ({
			selector: 'stash@{0}',
			subject: `On ${String(number)}-lane: ${String(number)}: paused work`,
		})),
	)
}

function stub_backlog(input: BacklogInput): void {
	const epics = input.epics ?? []
	const bodies = epic_bodies(epics)
	const children = child_texts(input.children ?? [], input.untriaged ?? [])

	stub_environment()
	stub_resumable(input)
	stub_listings(input, epics)
	// The classified reads. An epic the fixture has no body for is a body that
	// is simply absent, which is what it always meant here; a child it has no text for is a read that
	// failed for a reason asking again will not change, which is what an absent payload meant.
	vi.spyOn(git_gh_command, 'issue_get_body_classified').mockImplementation(async (number) => ({
		kind: 'read',
		text: bodies.get(number),
	}))
	vi.spyOn(git_gh_command, 'issue_get_state_and_relations_classified').mockImplementation(
		async (number) => to_child_read(children.get(number)),
	)
	vi.spyOn(git_gh_command, 'issue_blocked_by_references').mockResolvedValue([])
	stub_defect_priority(input)
}

// How a plan row names this repository's issue, so a case asserts the citation
// through `issue_cite` rather than restating the link's shape.
function cite(number: number, title?: string): string {
	return issue_cite.reference(REPO, String(number), title)
}

const backlog_fixture = {
	AT_BASELINE,
	REPO,
	cite,
	stub_backlog,
}

export { backlog_fixture }
export type { BacklogInput, ChildInput, EpicInput }
