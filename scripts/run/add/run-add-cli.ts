#!/usr/bin/env tsx
import { fileURLToPath } from 'node:url'
import { backlog_drive_restore } from '#scripts/backlog/backlog-drive-restore'
import { epic_issue, type EpicIssue } from '#scripts/epic/epic-issue'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { issue_number_shape } from '#scripts/issue/issue-number-shape'
import { lane_spent } from '#scripts/lane/lane-spent'
import { run_repair_attempt } from '#scripts/run/add/run-repair-attempt'
import { run_carry, type RunCarry } from '#scripts/run/carry/run-carry'
import { run_carry_added, type CarryAddition } from '#scripts/run/carry/run-carry-added'
import { run_invocation } from '#scripts/run/carry/run-invocation'
import { run_event_retry } from '#scripts/run/event/run-event-retry'
import { run_event_stream } from '#scripts/run/event/run-event-stream'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { run_add, type AddContext, type AddOutcome, type AddPorts, type IssueView } from './run-add'
import { run_add_epic } from './run-add-epic'
import { run_add_issue } from './run-add-issue'
import { run_add_withdrawn } from './run-add-withdrawn'

// `josh run:add <issue...> [--no-priority]` — the wiring around `run-add.ts`; `--retry --withdrawn`
// stands for every issue a person withdrew from the live run (`run-add-withdrawn.ts`).
// It refuses unless a `backlogrun` holds the carry record here: an issue labelled with no run to take
// it would be picked up by whichever run starts next, which is not what was asked. A run that named
// issues reads its list off the record — with `--only` or without, since a named run drains the pool
// only after that list — so the queued issues are written there too, and a bare `--only`, which names
// none, runs only what is written there (joshuafolkken/kit#8923); a pool run reads the labels alone.
// An epic root carries no label, so every run records it. Each added issue is announced as an `add`
// event, which wakes a `run:progress --wait` parked on a full house so the parent offers it the next
// freed lane.

const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const USAGE_EXIT_CODE = 2
const ARGV_OFFSET = 2
const ISSUE_PREFIX = '#'
const NO_PRIORITY_FLAG = '--no-priority'
const RETRY_FLAG = '--retry'
const WITHDRAWN_FLAG = '--withdrawn'
const FLAGS: ReadonlySet<string> = new Set([NO_PRIORITY_FLAG, RETRY_FLAG, WITHDRAWN_FLAG])
const RETRY_FAILED = 'Could not record the retry boundary.'
const USAGE = `Usage: josh run:add <issue...> [${NO_PRIORITY_FLAG}] [${RETRY_FLAG}] | ${RETRY_FLAG} ${WITHDRAWN_FLAG} [${NO_PRIORITY_FLAG}] — an epic is tracked as a root`
const NO_RUN_MESSAGE =
	'No backlogrun is running here, so nothing was added. Start one with `pnpm josh backlogrun N`.'

interface AddRequest {
	issues: ReadonlyArray<number>
	is_priority: boolean
	is_retry: boolean
	is_withdrawn: boolean
}

type Annotate = (issue: number) => string

interface LiveRun {
	target: string
	carry: RunCarry
}

function parse_issue(token: string): number | undefined {
	const digits = token.startsWith(ISSUE_PREFIX) ? token.slice(ISSUE_PREFIX.length) : token

	return issue_number_shape.ISSUE_NUMBER_PATTERN.test(digits) ? Number(digits) : undefined
}

// `--withdrawn` names its issues itself, so it takes no number and only beside `--retry`, the path
// that lifts a withdrawal; without it at least one number is asked for.
function is_issue_count_valid(argv: ReadonlyArray<string>, count: number): boolean {
	if (!argv.includes(WITHDRAWN_FLAG)) return count > 0

	return count === 0 && argv.includes(RETRY_FLAG)
}

// Every token but the flags must be an issue number: a typo is refused whole rather than adding the
// rest, so the queue never holds half of what was typed.
function parse_request(argv: ReadonlyArray<string>): AddRequest | undefined {
	const tokens = argv.filter((token) => !FLAGS.has(token))
	const issues = tokens.map((token) => parse_issue(token)).filter((issue) => issue !== undefined)

	if (issues.length !== tokens.length || !is_issue_count_valid(argv, issues.length)) {
		return undefined
	}

	return {
		issues: [...new Set(issues)],
		is_priority: !argv.includes(NO_PRIORITY_FLAG),
		is_retry: argv.includes(RETRY_FLAG),
		is_withdrawn: argv.includes(WITHDRAWN_FLAG),
	}
}

async function live_run(): Promise<LiveRun | undefined> {
	const directory = await run_carry.repository_directory()

	if (directory === undefined) return undefined

	const target = run_carry.carry_path(directory)
	const read = run_carry.read_carry(target)

	return read.kind === 'carried' ? { target, carry: read.carry } : undefined
}

// Re-read rather than reusing the record found before the labels were written: the parent may have
// marked an issue done in between, and writing the stale copy back would undo that.
function record(
	target: string,
	additions: ReadonlyArray<CarryAddition>,
	roots: ReadonlySet<number>,
	is_retry: boolean,
): void {
	const read = run_carry.read_carry(target)

	if (read.kind !== 'carried') {
		throw new Error('The backlogrun record disappeared; nothing was queued.')
	}

	const { invocation } = read.carry
	const is_named =
		run_invocation.issue_numbers(invocation) !== undefined || run_invocation.has_only(invocation)
	const recorded = is_named ? additions : additions.filter((addition) => roots.has(addition.issue))
	const retries = is_retry ? additions.map((addition) => addition.issue) : []

	run_carry_added.add_issues(target, read.carry, recorded, retries)
}

async function announce_retry(issue: number): Promise<void> {
	const target = await run_event_stream_emit.stream_target()

	if (target === undefined) throw new Error(RETRY_FAILED)

	const result = await run_event_stream_emit.append_at(
		target,
		run_event_stream.EVENT_KIND.ADD,
		run_event_retry.text_of(issue),
		new Date(),
	)

	if (!result.appended) throw new Error(RETRY_FAILED)
}

function added_text(issue: number, roots: ReadonlySet<number>): string {
	const text = `${ISSUE_PREFIX}${String(issue)}`

	return roots.has(issue) ? run_add_epic.event_text(text) : `added ${text}`
}

async function announce(
	issues: ReadonlyArray<number>,
	roots: ReadonlySet<number>,
	is_retry: boolean,
): Promise<void> {
	const [issue, ...rest] = issues

	if (issue === undefined) return

	if (is_retry) await announce_retry(issue)
	else await run_event_stream_emit.emit(run_event_stream.EVENT_KIND.ADD, added_text(issue, roots))

	await announce(rest, roots, is_retry)
}

async function prepare_repairs(request: AddRequest): Promise<ReadonlySet<number>> {
	if (!request.is_retry) return new Set()
	const prepared = await Promise.all(
		request.issues.map(async (issue) =>
			(await run_repair_attempt.prepare(String(issue))) ? issue : undefined,
		),
	)

	return new Set(prepared.filter((issue) => issue !== undefined))
}

// The blockers still open. A blocker whose state did not come back counts as open, so an issue is
// never reported free to run on a read that did not say so.
function view_of(issue: EpicIssue): IssueView {
	const blockers = (issue.blockedBy?.nodes ?? [])
		.filter((blocker) => epic_issue.normalize_state(blocker.state ?? '') !== epic_issue.CLOSED)
		.map((blocker) => blocker.number)

	return {
		is_open: epic_issue.is_open(issue.state),
		blockers,
		labels: epic_issue.label_names(issue),
	}
}

async function read_issue(issue: number): Promise<IssueView | undefined> {
	const read = await run_add_issue.read(issue)

	return read === undefined ? undefined : view_of(read)
}

async function apply_label(issue: number, label: string): Promise<boolean> {
	return await git_gh_command.issue_add_label(String(issue), label)
}

async function clear_label(issue: number, label: string): Promise<boolean> {
	return await git_gh_command.issue_clear_label(String(issue), label)
}

const GH_PORTS: AddPorts = { read_issue, apply_label, clear_label }

// The settlements `--retry` lifts: a park, and a person's withdrawal (joshuafolkken/kit#8599).
const RETRY_LIFTED_KINDS: ReadonlySet<string> = new Set([
	run_event_stream.EVENT_KIND.PARK,
	run_event_stream.EVENT_KIND.WITHDRAW,
])

async function context_of(
	live: LiveRun,
	is_retry: boolean,
	repairs: ReadonlySet<number>,
): Promise<AddContext> {
	const lanes = await lane_spent.lanes_in_use()
	const events = await run_event_stream_emit.current_events(is_retry)
	const active = backlog_drive_restore.active_issues(events)
	const terminal = events.filter((event) => !RETRY_LIFTED_KINDS.has(event.kind))

	return {
		is_retry,
		repairs,
		done: live.carry.done ?? [],
		active: new Set([...active, ...lanes.working, ...lanes.unread]),
		withdrawn: new Set(backlog_drive_restore.withdrawn_issues(events).map(Number)),
		settled: new Set([
			...(live.carry.merged_issues ?? []),
			...backlog_drive_restore.settled_issues(terminal),
		]),
		tracked: run_add_epic.tracked_of(live.carry),
	}
}

function no_annotation(): string {
	return ''
}

function report(
	outcomes: ReadonlyArray<AddOutcome>,
	is_priority: boolean,
	annotate: Annotate = no_annotation,
): number {
	for (const outcome of outcomes) {
		console.info(`${run_add.describe(outcome, is_priority)}${annotate(outcome.issue)}`)
	}

	return run_add.is_all_added(outcomes) ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE
}

async function add(
	request: AddRequest,
	live: LiveRun,
	ports: AddPorts,
	annotate: Annotate = no_annotation,
): Promise<number> {
	const repairs = await prepare_repairs(request)
	const outcomes: ReadonlyArray<AddOutcome> = await run_add.add_all(
		request.issues,
		request.is_priority,
		ports,
		await context_of(live, request.is_retry, repairs),
	)
	const additions = run_add.additions_of(outcomes, request.is_priority)
	const roots = run_add.roots_of(outcomes)

	if (additions.length === 0) return report(outcomes, request.is_priority, annotate)

	await announce(
		additions.map((addition) => addition.issue).filter((issue) => !repairs.has(issue)),
		roots,
		request.is_retry,
	)
	record(live.target, additions, roots, request.is_retry)

	return report(outcomes, request.is_priority, annotate)
}

// The issues `--withdrawn` stands for, read off the run's events, through the same `--retry` path.
async function add_withdrawn(request: AddRequest, live: LiveRun, ports: AddPorts): Promise<number> {
	const events = await run_event_stream_emit.current_events(true)
	const issues = run_add_withdrawn.targets(events)

	if (issues.length === 0) {
		console.info(run_add_withdrawn.NO_WITHDRAWN_MESSAGE)

		return SUCCESS_EXIT_CODE
	}

	return await add({ ...request, issues }, live, ports, (issue) =>
		run_add_withdrawn.suffix_of(events, issue),
	)
}

async function run(argv: ReadonlyArray<string>, ports: AddPorts = GH_PORTS): Promise<number> {
	const request = parse_request(argv)

	if (request === undefined) {
		console.error(USAGE)

		return USAGE_EXIT_CODE
	}

	const live = await live_run()

	if (live === undefined) {
		console.error(NO_RUN_MESSAGE)

		return FAILURE_EXIT_CODE
	}

	if (request.is_withdrawn) return await add_withdrawn(request, live, ports)

	return await add(request, live, ports)
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const run_add_cli = { NO_RUN_MESSAGE, USAGE, parse_request, run }

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(ARGV_OFFSET))

export { run_add_cli }
