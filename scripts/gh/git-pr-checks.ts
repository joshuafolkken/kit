import { package_name_schema } from '#scripts/git/git-schemas'
import { poll, PR_POLL_SCHEDULES, type BackoffSchedule, type PollOptions } from '#scripts/lib/poll'
import { wait_line, type WaitOutput } from '#scripts/lib/wait-line'
import { git_gh_pr_auto_merge } from './git-gh-pr-auto-merge'
import { git_gh_pr_snapshot } from './git-gh-pr-snapshot'
import {
	describe_pr_failure,
	evaluate_pr_state,
	is_auto_merge_blocked,
	is_merge_conflict,
	is_review_decision_decisive,
	PrConflictError,
	REQUIRED_CHECKS,
	type PrEvaluation,
} from './git-pr-checks-eval'
import {
	git_pr_checks_gate,
	type PrStateFetcher,
	type ReviewDecisionPredicate,
} from './git-pr-checks-gate'
import { blocked_cause, missing_context_error } from './git-pr-checks-missing'
import { git_pr_checks_no_runs, NoRunsError } from './git-pr-checks-no-runs'
import { parse_pr_state_snapshot, read_string, type PrStateSnapshot } from './git-pr-checks-parse'

const SECONDS_TO_MS = 1000
const CHECK_WAIT_INTERVAL_MS = 20_000
// The wait has to outlast what the CI it is watching is allowed to take, or it gives up on a run
// that is still legitimately progressing — which happened to consumers whose
// suite includes E2E: `followup` became a command that needed `JOSH_CI_TIMEOUT_SECONDS` set by hand
// on every invocation and, when that was forgotten, exited red beside a CI that was still running.
// The budget is therefore read off the distributed `templates/workflows/ci.yml` rather than picked
// as a round number: its longest chain includes `e2e` and the `playwright-image` job it needs,
// with runner-queue headroom on top. A unit test walks the `needs` graph of the distributed
// workflows and fails if any declared budget outgrows this value; a job that declares no cap is a
// gap the number cannot promise to cover rather than a reason to inflate it. Waiting longer costs
// nothing on a fast project: polling returns as soon as the checks settle, and a failed check throws
// immediately rather than waiting out the budget.
const DEFAULT_TIMEOUT_SECONDS = 1920

// The poll loop sleeps between attempts and not after the last one, so spanning a budget takes one
// more attempt than the budget holds intervals; otherwise the wait ends one interval early.
function compute_max_attempts(timeout_seconds: number, interval_ms: number): number {
	return Math.ceil(timeout_seconds / (interval_ms / SECONDS_TO_MS)) + 1
}

const DEFAULT_MAX_ATTEMPTS = compute_max_attempts(DEFAULT_TIMEOUT_SECONDS, CHECK_WAIT_INTERVAL_MS)

function get_configured_max_attempts(): number {
	const environment_seconds = Number(process.env['JOSH_CI_TIMEOUT_SECONDS'])

	return Number.isFinite(environment_seconds) && environment_seconds > 0
		? compute_max_attempts(environment_seconds, CHECK_WAIT_INTERVAL_MS)
		: DEFAULT_MAX_ATTEMPTS
}

const CHECK_MAX_ATTEMPTS = get_configured_max_attempts()
const DEFAULT_STABLE_READS = 2

// One authoritative gate poll is enough once `pr_checks_watch` has returned — every check finished, or
// its budget ran out on a pending read. The two reads exist for the pending→settled window a bare poll
// opens on, and a returned watch has either spanned that window or seen its pending side, which the
// poll's first settled read then closes — so a second interval merely re-proves it (#5080).
const WATCH_CONFIRMED_STABLE_READS = 1

// **A read that failed is not a verdict.** The loop reads every twenty seconds, so a dropped connection,
// a rate limit or one request over its budget is the kind of failure the *next* poll answers — and
// ending a merge wait on one of them costs the whole run again, so the fetch catches them rather
// than rejecting straight out of the loop.
//
// **The cap is what keeps "ask again" from becoming "wait out the budget in silence".** Three
// consecutive failures and the wait ends carrying the failure that caused it, so an endpoint that has
// stopped answering is reported as itself rather than as a timeout thirty minutes later. The counter
// is *consecutive*: any successful read puts it back to zero, because what it measures is "nobody is
// answering", not "the run has been unlucky".
//
// **The loop's own budget is unchanged**, so nothing here can extend a wait: a fetch that never
// succeeds still runs out of attempts. And a failed read never counts as a passing one — it resets
// the stable-read window, so an unread state is never taken as a settled answer.
const MAX_CONSECUTIVE_READ_FAILURES = 3

// The wait's own timeout, named so a caller can tell it apart from a failing check. The bounded
// watch in `git-pr-checks-watch.ts` answers `timed_out` for one and rethrows the other, and matching
// on prose is the only distinction the loop offers.
const PR_CHECKS_TIMEOUT_MESSAGE = 'Timed out while waiting for PR checks to complete.'

function is_pr_checks_timeout(error: unknown): boolean {
	return error instanceof Error && error.message === PR_CHECKS_TIMEOUT_MESSAGE
}

// The conservative answer, and the one every evaluator that does not say gets: read it every poll.
function should_always_read_review_decision(): boolean {
	return true
}

// What the loop asks of each snapshot, and what it says when the answer is `failure`.
//
// The merge gate's own verdict is the strictest question anyone asks of a pull request: mergeable
// *and* every required check green *and* no change request standing. `gh pr checks --watch` asks a
// much weaker one — have the checks finished? Hard-coding the strict verdict in the loop would hand
// it to the watch too: on a repository whose `mergeable_state` is `blocked`, the watch could never
// succeed, and a standing change request would make it *throw*. Naming the question is what keeps
// the two apart.
//
// **`should_read_review_decision` is part of the same question.** An evaluator that never reads
// `review_decision` must not make the fetcher pay for it, and one that does must get a value read in
// the poll it decides on. Omitting it reads the listing on every poll, so a new evaluator is never
// silently cheaper than it is correct.
interface PrStateEvaluator {
	evaluate: (snapshot: PrStateSnapshot) => PrEvaluation
	describe: (snapshot: PrStateSnapshot) => string
	should_read_review_decision?: ReviewDecisionPredicate
}

// The merge gate's verdict, and the default: an omitted `evaluator` leaves every existing caller
// exactly where it was.
const MERGE_GATE_EVALUATOR: PrStateEvaluator = {
	evaluate: evaluate_pr_state,
	describe: describe_pr_failure,
	should_read_review_decision: is_review_decision_decisive,
}

interface WaitForPrSuccessOptions {
	branch_name: string
	fetcher: PrStateFetcher
	interval_ms: number
	max_attempts: number
	// Lengthens the waits within the `(max_attempts - 1) × interval_ms` budget (`poll.ts`).
	backoff?: BackoffSchedule
	required_stable_reads: number
	evaluator?: PrStateEvaluator
	// Asked before every poll; a throw ends the wait with that error. `josh followup` stops here on a
	// person's unread issue update (`issue-watch-gate.ts`).
	before_poll?: (() => Promise<void>) | undefined
	// Where the wait line goes; standard output unless a test captures it.
	output?: WaitOutput | undefined
}

const PR_WAIT_LABEL = 'Checking PR status'

function parse_repo_name_from_package(package_json_content: string): string {
	const result = package_name_schema.safeParse(JSON.parse(package_json_content))

	if (!result.success) {
		throw new Error('package.json name field is missing or not a non-empty string')
	}

	return result.data.name
}

function advance_stable_count(previous: number, state: PrEvaluation): number {
	return state === 'success' ? previous + 1 : 0
}

function failure_error(message: string, snapshot: PrStateSnapshot): Error {
	if (is_merge_conflict(snapshot.merge_state_status)) return new PrConflictError(message)

	return missing_context_error(message, snapshot) ?? new Error(message)
}

function classify_poll_result(input: {
	snapshot: PrStateSnapshot
	stable_count: number
	required_stable_reads: number
	evaluator: PrStateEvaluator
}): { is_done: boolean; next_stable_count: number } {
	const state = input.evaluator.evaluate(input.snapshot)

	if (state === 'failure') {
		throw failure_error(input.evaluator.describe(input.snapshot), input.snapshot)
	}

	const next_stable_count = advance_stable_count(input.stable_count, state)

	return {
		is_done: next_stable_count >= input.required_stable_reads,
		next_stable_count,
	}
}

interface PollAttempt {
	options: WaitForPrSuccessOptions
	stable_count: number
	failure_count: number
}

interface PollAttemptResult {
	snapshot?: PrStateSnapshot
	next_stable_count: number
	next_failure_count: number
	// What this poll could not be read with, carried so that a wait ending on an unreadable poll can
	// report *that* rather than the timeout. Absent on every poll that was read.
	read_failure?: unknown
	// The last read of a poll that was not done, so a wait ending on the timeout can name what it was
	// still blocked on (joshuafolkken/kit#5780).
	last_snapshot?: PrStateSnapshot
}

// The two things one poll can come back with, kept apart so that only the *read* is retried. The
// throw `classify_poll_result` raises on a `failure` verdict is an answer — the checks are red — and
// retrying it would undo the fast fail on a red check.
type SnapshotRead =
	{ kind: 'read'; snapshot: PrStateSnapshot } | { kind: 'unreadable'; cause: unknown }

async function read_pr_state(
	input: PollAttempt,
	evaluator: PrStateEvaluator,
): Promise<SnapshotRead> {
	try {
		const snapshot = await input.options.fetcher(
			input.options.branch_name,
			evaluator.should_read_review_decision ?? should_always_read_review_decision,
		)

		return { kind: 'read', snapshot }
	} catch (error) {
		if (error instanceof NoRunsError) throw error

		return { kind: 'unreadable', cause: error }
	}
}

// The unreadable branch: count it, give up at the cap with the failure that caused it, and otherwise
// wait out the interval exactly as a pending poll does — without the sleep a broken endpoint would be
// spun on rather than re-read.
function retry_after_unreadable(input: PollAttempt, cause: unknown): PollAttemptResult {
	const next_failure_count = input.failure_count + 1
	if (next_failure_count >= MAX_CONSECUTIVE_READ_FAILURES) throw cause

	// The reason goes in the line. Where the next read succeeds nothing else ever reports these, and
	// an operator cannot tell a rate limit from expired auth from a dropped connection without it.
	console.warn(
		`Could not read the PR state (${String(next_failure_count)}/${String(MAX_CONSECUTIVE_READ_FAILURES)}); asking again on the next poll: ${String(cause)}`,
	)

	return { next_stable_count: 0, next_failure_count, read_failure: cause }
}

// What the loop throws when it runs out of attempts. A wait whose **last** poll could not be read
// ends on that failure rather than on the timeout: reporting expired auth or a rate limit as "the
// checks are still running" is exactly the misread this file refuses everywhere else, and
// `is_pr_checks_timeout` would otherwise let `git-pr-checks-watch.ts` answer `timed_out` for it.
// The timeout keeps its exact message for that match and names the block in its `cause`.
function timeout_error(last_snapshot: PrStateSnapshot | undefined): Error {
	const cause = last_snapshot && blocked_cause(last_snapshot, REQUIRED_CHECKS)

	return cause === undefined
		? new Error(PR_CHECKS_TIMEOUT_MESSAGE)
		: new Error(PR_CHECKS_TIMEOUT_MESSAGE, { cause })
}

function to_exhaustion_error(carried: PollAttemptResult): unknown {
	return carried.read_failure ?? timeout_error(carried.last_snapshot)
}

async function attempt_pr_success_poll(input: PollAttempt): Promise<PollAttemptResult> {
	const evaluator = input.options.evaluator ?? MERGE_GATE_EVALUATOR
	const read = await read_pr_state(input, evaluator)
	if (read.kind === 'unreadable') return retry_after_unreadable(input, read.cause)

	const classification = classify_poll_result({
		snapshot: read.snapshot,
		stable_count: input.stable_count,
		required_stable_reads: input.options.required_stable_reads,
		evaluator,
	})

	if (classification.is_done) {
		return { snapshot: read.snapshot, next_stable_count: 0, next_failure_count: 0 }
	}

	return {
		next_stable_count: classification.next_stable_count,
		next_failure_count: 0,
		last_snapshot: read.snapshot,
	}
}

// Under a schedule whose waits lengthen, a poll that read a different pull request state from the
// one before waits the schedule's first interval again, and an unreadable poll reads as a change.
function pr_poll_options(
	options: WaitForPrSuccessOptions,
	progress: { carried: PollAttemptResult },
): PollOptions {
	const cadence = { attempts: options.max_attempts, interval_ms: options.interval_ms }
	if (options.backoff === undefined) return cadence

	function seen(): string {
		return JSON.stringify({ last: progress.carried.last_snapshot })
	}

	return { ...cadence, backoff: { schedule: options.backoff, seen } }
}

async function poll_pr_success(options: WaitForPrSuccessOptions): Promise<PrStateSnapshot> {
	// The whole carry-over of one poll into the next, in one value: the stable-read window, the
	// consecutive-failure count, and what the last poll could not be read with.
	const progress: { carried: PollAttemptResult } = {
		carried: { next_stable_count: 0, next_failure_count: 0 },
	}
	const snapshot = await poll.poll_for(
		async () => {
			await options.before_poll?.()
			const carried = await attempt_pr_success_poll({
				options,
				stable_count: progress.carried.next_stable_count,
				failure_count: progress.carried.next_failure_count,
			})

			Object.assign(progress, { carried })

			return carried.snapshot
		},
		pr_poll_options(options, progress),
	)
	if (snapshot !== undefined) return snapshot

	throw to_exhaustion_error(progress.carried)
}

// One live elapsed line for the whole wait rather than a line per poll (#9822).
async function wait_for_pr_success(options: WaitForPrSuccessOptions): Promise<PrStateSnapshot> {
	return await wait_line.during(
		PR_WAIT_LABEL,
		async () => await poll_pr_success(options),
		options.output,
	)
}

// The snapshot module rather than `git-gh-command`, which is deliberate: `git-gh-command` also
// exposes the watch, and the watch now polls through this file. Naming the
// one read it actually needs keeps that from closing into an import cycle.
//
// **Three requests, and a fourth only where it can change the answer.** The pull request detail and
// the two commit listings are read every poll because `mergeable_state` and the rollup both move
// while CI runs; the review listing is read when the predicate says this poll's verdict turns on it.
// Reading the review only when it can change the verdict keeps a long wait's request count down
// (joshuafolkken/kit#1043). A GraphQL snapshot already carries it: one query per poll (#7143).
async function default_fetch_pr_state(
	branch_name: string,
	should_read_review_decision: ReviewDecisionPredicate = should_always_read_review_decision,
): Promise<PrStateSnapshot> {
	const checks = await git_gh_pr_snapshot.pr_get_checks_snapshot(branch_name)
	const snapshot = parse_pr_state_snapshot(checks.snapshot_json)

	if (!should_read_review_decision(snapshot)) return snapshot

	const decision = await git_gh_pr_snapshot.pr_read_review_decision(checks)

	return { ...snapshot, review_decision: read_string(decision) }
}

// **`required_stable_reads` is a parameter, not a constant, so the caller can lower it** — `run_checks`
// passes `WATCH_CONFIRMED_STABLE_READS` when the watch returned. It defaults to
// `DEFAULT_STABLE_READS`, so every caller that names only the branch is exactly where it was.
// What a caller is shown of each poll it waits on — `followup` reports the checks to the run's event
// stream from it (joshuafolkken/kit#3770). It decides nothing: the wait reads the same snapshot.
type SnapshotObserver = (snapshot: PrStateSnapshot) => Promise<void>

// Gated per wait: a poll where the head's checks did not move reuses the last snapshot (#7238).
function observed_fetcher(observe: SnapshotObserver | undefined): PrStateFetcher {
	const fetch_gated = git_pr_checks_no_runs.guard_fetcher(
		git_pr_checks_gate.gate_fetcher(default_fetch_pr_state),
	)
	if (observe === undefined) return fetch_gated

	return async function fetch_observed(
		branch_name: string,
		should_read_review_decision: ReviewDecisionPredicate,
	): Promise<PrStateSnapshot> {
		const snapshot = await fetch_gated(branch_name, should_read_review_decision)

		await observe(snapshot)

		return snapshot
	}
}

async function wait_for_pr_success_default(
	branch_name: string,
	required_stable_reads: number = DEFAULT_STABLE_READS,
	before_poll?: () => Promise<void>,
	observe?: SnapshotObserver,
): Promise<PrStateSnapshot> {
	return await wait_for_pr_success({
		branch_name,
		fetcher: observed_fetcher(observe),
		interval_ms: CHECK_WAIT_INTERVAL_MS,
		max_attempts: CHECK_MAX_ATTEMPTS,
		backoff: PR_POLL_SCHEDULES.checks_gated,
		required_stable_reads,
		before_poll,
	})
}

// Where a pull request GitHub merges on its own stands. `failed` is what
// auto-merge never fires under — a red required check, a conflict, a requested change — so a wait on
// it ends now rather than at the budget; a red check outside the required list is not among them
// (`is_auto_merge_blocked`). One detail read answers both merged and the gate (joshuafolkken/kit#6721);
// only a read that failed asks `pr_is_merged`, and otherwise answers `waiting`, so a poll asks again.
type MergeProgress = 'merged' | 'failed' | 'waiting'

function to_merge_progress(snapshot: PrStateSnapshot): MergeProgress {
	if (snapshot.is_merged === true) return 'merged'

	return is_auto_merge_blocked(snapshot) ? 'failed' : 'waiting'
}

async function read_merge_progress(branch_name: string): Promise<MergeProgress> {
	try {
		return to_merge_progress(await default_fetch_pr_state(branch_name))
	} catch {
		return (await git_gh_pr_auto_merge.pr_is_merged(branch_name)) ? 'merged' : 'waiting'
	}
}

// **The wait for a pull request GitHub merges on its own.** Once auto-merge is enabled, the merge gate
// above is the wrong question: the merge lands the moment the checks pass, and a merged pull request
// never reads as mergeable again, so `wait_for_pr_success` would run out its budget on one that is
// already in. The budget is the gate's, so the two waits give up alike.
async function wait_for_pr_merged(branch_name: string): Promise<MergeProgress> {
	let progress: MergeProgress = 'waiting'

	await poll.poll_until(
		async () => {
			progress = await read_merge_progress(branch_name)

			return progress !== 'waiting'
		},
		{
			attempts: CHECK_MAX_ATTEMPTS,
			interval_ms: CHECK_WAIT_INTERVAL_MS,
			backoff: { schedule: PR_POLL_SCHEDULES.merge },
		},
	)

	return progress
}

const git_pr_checks = {
	read_merge_progress,
	wait_for_pr_merged,
	wait_for_pr_success: wait_for_pr_success_default,
}

export {
	git_pr_checks,
	parse_repo_name_from_package,
	wait_for_pr_success,
	compute_max_attempts,
	get_configured_max_attempts,
	DEFAULT_STABLE_READS,
	WATCH_CONFIRMED_STABLE_READS,
	DEFAULT_MAX_ATTEMPTS,
	MAX_CONSECUTIVE_READ_FAILURES,
	DEFAULT_TIMEOUT_SECONDS,
	CHECK_WAIT_INTERVAL_MS,
	PR_CHECKS_TIMEOUT_MESSAGE,
	SECONDS_TO_MS,
	is_pr_checks_timeout,
	default_fetch_pr_state,
	observed_fetcher,
	MERGE_GATE_EVALUATOR,
	should_always_read_review_decision,
}
export type { MergeProgress, PrStateEvaluator, SnapshotObserver }
export {
	collect_blocking_failures,
	describe_pr_failure,
	evaluate_pr_state,
} from './git-pr-checks-eval'
export type { PrEvaluation } from './git-pr-checks-eval'
export { parse_pr_state_snapshot } from './git-pr-checks-parse'
export type { RollupCheck, PrStateSnapshot } from './git-pr-checks-parse'

export { type PrStateFetcher, type ReviewDecisionPredicate } from './git-pr-checks-gate'
