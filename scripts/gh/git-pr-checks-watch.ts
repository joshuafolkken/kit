import { PR_POLL_SCHEDULES } from '#scripts/lib/poll'
import {
	CHECK_WAIT_INTERVAL_MS,
	compute_max_attempts,
	default_fetch_pr_state,
	DEFAULT_STABLE_READS,
	is_pr_checks_timeout,
	observed_fetcher,
	SECONDS_TO_MS,
	wait_for_pr_success,
	type PrStateEvaluator,
	type SnapshotObserver,
} from './git-pr-checks'
import { collect_blocking_failures, type PrEvaluation } from './git-pr-checks-eval'
import {
	CHECK_STATUS_FAIL,
	CHECK_STATUS_PENDING,
	type PrStateSnapshot,
} from './git-pr-checks-parse'

// The bounded look at a pull request's checks that `gh pr checks <branch> --watch` gives.
//
// **`--watch` is a streaming call and REST has no counterpart** — it holds the connection open and
// redraws a table as each check settles, which no sequence of `gh api` requests reproduces.
// What it is *used* for does have one: `git-pr-followup.ts` discards its
// result entirely, so the answer its one caller needs is "did the checks settle within two minutes",
// which the poll loop in `git-pr-checks.ts` already computes. No new loop is written here; this is
// that loop with a two-minute budget.
//
// **`git-pr.ts` does not call this.** It would read only `timed_out`, and `followup` restarts the
// same wait the moment it returns — the same answer waited for twice — so `pnpm josh git` returns as
// soon as the pull request is open.
//
// **What is lost is the live table.** `gh` printed each check's name and state as it changed; the
// poll shows one `Checking PR status` elapsed line instead. The trade is accepted because the display was
// never load-bearing — no caller parsed it — and because keeping it would have left the merge gate's
// last GraphQL call in place, which is a 403 in a cloud session.

// The polling budget, unchanged from the `execa` timeout it replaces and still expressed in
// milliseconds because `git-gh-command.test.ts` asserts it in that unit. It bounds the *sleeps*
// rather than the wall clock: each poll's own requests sit on top, so a slow API overruns it
// slightly — which the killed subprocess it replaces did not.
const PR_CHECKS_WATCH_TIMEOUT_MS = 120_000
const WATCH_TIMED_OUT_NOTE = '⏱️ pr checks --watch timed out.'
const NO_CHECKS_MESSAGE = 'gh api reported no checks on the branch'
const CHECKS_FAILED_MESSAGE = 'gh api reported a failing check on the branch'

interface WatchResult {
	timed_out: boolean
}

// **The watch asks a weaker question than the merge gate, and that difference is load-bearing.**
// `evaluate_pr_state` answers `success` only for a pull request that is *mergeable*: `CLEAN` merge
// state, every required check green, no change request standing. `gh pr checks --watch` knows
// nothing about any of that — it waits for the checks and exits non-zero if one fails. Handing the watch
// the merge gate's verdict would break it on a repository that requires an approving review, where
// `mergeable_state` is `blocked`: the watch could never succeed, so it would report "CI still
// running" over a green build, and a standing change request would end it non-zero on something the
// `--watch` ignores outright.
//
// **An empty rollup is `pending`, not `failure`** — deliberately, and it is the one place the watch
// answers differently on the first poll than at the end. `followup` starts this right after the
// pull request is opened, where GitHub routinely has not attached a single check run yet; failing
// there would end the run red on a perfectly healthy one. Whether the branch really has no checks is
// asked once, after the budget runs out — see `pr_checks_watch`.

// **A blocking failure is asked first** (joshuafolkken/kit#5389): a red check the merge gate refuses
// on — `collect_blocking_failures`, the gate's own predicate — already makes the pull request
// unmergeable, so waiting for a pending E2E cannot change the verdict and only delays it. The cost is
// that the E2E's own red is learned one push later.
function evaluate_checks_settled(snapshot: PrStateSnapshot): PrEvaluation {
	if (collect_blocking_failures(snapshot).length > 0) return 'failure'

	if (
		snapshot.rollup.length === 0 ||
		snapshot.rollup.some((check) => check.status === CHECK_STATUS_PENDING)
	) {
		return 'pending'
	}

	return 'success'
}

function describe_checks_failure(snapshot: PrStateSnapshot): string {
	const failed = snapshot.rollup.filter((check) => check.status === CHECK_STATUS_FAIL)

	return `${CHECKS_FAILED_MESSAGE}: ${failed.map((check) => check.name).join(', ')}`
}

// **The watch never reads `review_decision`**, so the poll must not spend a request fetching it. It
// is the same difference `evaluate_checks_settled` is written for, said to the fetcher instead of to
// the verdict: three requests a poll rather than four.
function should_never_read_review_decision(): boolean {
	return false
}

const CHECKS_SETTLED_EVALUATOR: PrStateEvaluator = {
	evaluate: evaluate_checks_settled,
	describe: describe_checks_failure,
	should_read_review_decision: should_never_read_review_decision,
}

// `observe` sees the watch's polls too, so a red wait's checks line is replaced while the new CI is
// still pending rather than only after the watch (joshuafolkken/kit#3770).
async function watch_until_settled(branch_name: string, observe?: SnapshotObserver): Promise<void> {
	await wait_for_pr_success({
		branch_name,
		fetcher: observed_fetcher(observe),
		interval_ms: CHECK_WAIT_INTERVAL_MS,
		max_attempts: compute_max_attempts(
			PR_CHECKS_WATCH_TIMEOUT_MS / SECONDS_TO_MS,
			CHECK_WAIT_INTERVAL_MS,
		),
		backoff: PR_POLL_SCHEDULES.checks_gated,
		required_stable_reads: DEFAULT_STABLE_READS,
		evaluator: CHECKS_SETTLED_EVALUATOR,
	})
}

// `gh pr checks` exited non-zero for a branch with no checks at all just as it did for a failed one,
// and `git-pr-followup.ts` relies on that to fail rather than spend its whole 32-minute budget on a
// required check that is *missing* rather than pending. Asking after the
// budget rather than on every poll is what keeps a pull request whose checks have not registered yet
// from failing on the first read: two minutes is the grace, and an empty rollup at the end of them
// is the answer `gh` gave immediately.
async function fail_when_no_checks(branch_name: string): Promise<void> {
	const snapshot = await default_fetch_pr_state(branch_name, should_never_read_review_decision)
	if (snapshot.rollup.length === 0) throw new Error(NO_CHECKS_MESSAGE)
}

// Running out the budget is the answer `timed_out` carries, exactly as the killed `gh` process was.
// Everything else — a failing check, an unreadable read, a branch with no checks — is rethrown, which
// is what the caller already handles: `git-pr-followup.ts` swallows it and falls through to its own
// poll.
async function pr_checks_watch(
	branch_name: string,
	observe?: SnapshotObserver,
): Promise<WatchResult> {
	try {
		await watch_until_settled(branch_name, observe)

		return { timed_out: false }
	} catch (error) {
		if (!is_pr_checks_timeout(error)) throw error
		await fail_when_no_checks(branch_name)
		console.info(WATCH_TIMED_OUT_NOTE)

		return { timed_out: true }
	}
}

const git_pr_checks_watch = { pr_checks_watch }

export {
	git_pr_checks_watch,
	fail_when_no_checks,
	CHECKS_SETTLED_EVALUATOR,
	should_never_read_review_decision,
	evaluate_checks_settled,
	describe_checks_failure,
	PR_CHECKS_WATCH_TIMEOUT_MS,
	NO_CHECKS_MESSAGE,
	CHECKS_FAILED_MESSAGE,
}
export type { WatchResult }
