import { z } from 'zod'
import { git_gh_api_path } from './git-gh-api-path'
import { git_gh_exec } from './git-gh-exec'
import { REQUIRED_CHECKS } from './git-pr-checks-eval'
import type { PrStateFetcher, ReviewDecisionPredicate } from './git-pr-checks-gate'
import { absent_required } from './git-pr-checks-missing'
import type { PrStateSnapshot } from './git-pr-checks-parse'

// **A pull request head GitHub started no `pull_request` run for** (joshuafolkken/kit#9360). A push
// that created no `synchronize` run leaves the required checks absent with nothing pending to bring
// them, so the wait read it as "not started yet" and ran its whole 32-minute budget out into a
// timeout — and the supervisor relaunched a child that met the same head. Asking Actions for the
// head's `pull_request` runs tells "not started yet" from "never will": a count of zero that holds for
// `NO_RUNS_GRACE_MS` on the same head ends the wait by name.
//
// **Read only while it can matter**: a head is asked about only while a required check is absent and
// the pull request is not `CLEAN`, and never again once one of its runs was seen — a healthy head
// costs one request, and a repository with no Actions whose checks all report is never asked. A read
// that fails is no evidence and leaves the count where it was.
const NO_RUNS_GRACE_MS = 300_000
const NO_RUNS_LEAD = 'no pull_request run for head '
const MERGE_STATE_CLEAN = 'CLEAN'

class NoRunsError extends Error {
	override name = 'NoRunsError'
	readonly head_sha: string

	constructor(head_sha: string, options?: ErrorOptions) {
		super(`${NO_RUNS_LEAD}${head_sha}`, options)
		this.head_sha = head_sha
	}
}

function is_no_runs_cause(message: string): boolean {
	return message.startsWith(NO_RUNS_LEAD)
}

const run_count_schema = z.looseObject({ total_count: z.number() })

function runs_path(head_sha: string): string {
	return `${git_gh_api_path.repo_api_path()}/actions/runs?head_sha=${head_sha}&event=pull_request&per_page=1`
}

async function read_run_count(head_sha: string): Promise<number | undefined> {
	try {
		const body = await git_gh_exec.exec_gh_api({ path: runs_path(head_sha) })

		return run_count_schema.parse(JSON.parse(body)).total_count
	} catch {
		return undefined
	}
}

// The heads no longer watched — a run was seen on it, or a new head replaced it — and when each other
// head was first read with none.
const settled_heads = new Set<string>()
const first_runless_at = new Map<string, number>()

function forget_no_runs(): void {
	settled_heads.clear()
	first_runless_at.clear()
}

// A head replaced by a pushed commit: a read that still returns it while GitHub moves the pull
// request's head must not end the next wait on the old head's spent grace.
function release_head(head_sha: string): void {
	first_runless_at.delete(head_sha)
	settled_heads.add(head_sha)
}

function is_watched(snapshot: PrStateSnapshot, head_sha: string): boolean {
	const is_answered = snapshot.merge_state_status === MERGE_STATE_CLEAN
	if (is_answered || settled_heads.has(head_sha)) return false

	return absent_required(snapshot, REQUIRED_CHECKS).length > 0
}

function has_outlasted_grace(head_sha: string, now: number): boolean {
	const first = first_runless_at.get(head_sha)
	if (first !== undefined) return now - first >= NO_RUNS_GRACE_MS
	first_runless_at.set(head_sha, now)

	return false
}

// Whether the head's count of zero has held past the grace; a run seen marks the head for good.
function is_runless(head_sha: string, count: number | undefined, now: number): boolean {
	if (count === undefined) return false
	if (count === 0) return has_outlasted_grace(head_sha, now)
	settled_heads.add(head_sha)

	return false
}

async function assert_runs(snapshot: PrStateSnapshot): Promise<void> {
	const { head_sha } = snapshot
	if (head_sha === undefined || !is_watched(snapshot, head_sha)) return
	const count = await read_run_count(head_sha)

	if (is_runless(head_sha, count, Date.now())) throw new NoRunsError(head_sha)
}

// The fetcher whose read ends the wait with `NoRunsError` once the head's runless grace ran out.
function guard_fetcher(fetcher: PrStateFetcher): PrStateFetcher {
	return async function fetch_guarded(
		branch_name: string,
		should_read_review_decision: ReviewDecisionPredicate,
	): Promise<PrStateSnapshot> {
		const snapshot = await fetcher(branch_name, should_read_review_decision)

		await assert_runs(snapshot)

		return snapshot
	}
}

const git_pr_checks_no_runs = {
	forget_no_runs,
	guard_fetcher,
	is_no_runs_cause,
	release_head,
}

export { git_pr_checks_no_runs, NO_RUNS_GRACE_MS, NoRunsError }
