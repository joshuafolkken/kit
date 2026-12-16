import { api_auth } from '#scripts/agent/api-auth'
import { RERUNS_SPENT_MESSAGE } from '#scripts/followup/followup-job-rerun'
import { UNREADABLE_COMMENTS_STOP } from '#scripts/gh/git-gh-comments-unreadable'
import { gh_retry } from '#scripts/gh/git-gh-retry'
import { PR_CHECKS_TIMEOUT_MESSAGE } from '#scripts/gh/git-pr-checks'
import { git_pr_checks_failed } from '#scripts/gh/git-pr-checks-failed'
import { is_blocked_cause } from '#scripts/gh/git-pr-checks-missing'
import { git_pr_checks_no_runs } from '#scripts/gh/git-pr-checks-no-runs'
import { NO_CHECKS_MESSAGE } from '#scripts/gh/git-pr-checks-watch'
import { git_error } from '#scripts/git/git-error'
import type { StopRecord } from '#scripts/lane/lane-ledger-schema'
import type { UnpinnedStop } from '#scripts/lane/lane-ledger-schema-ship'
import { run_ship_review, type StopFinding } from './run-ship-review'
import { run_ship_stage, type Stage } from './run-ship-stage'

// Why a `josh ship` stage stopped, beside the stage it stopped at: a review that found something, a
// merge git could not finish, a check that went red, or the infrastructure — a rate limit, a check list
// GitHub did not return, a network blip — that a re-run clears (joshuafolkken/kit#3998).
//
// **Only a stage whose output is the tooling's own is read for infrastructure**: a gate's or a review's
// output carries test titles and findings, which may name a rate limit without being one, and their
// stops are the quality gate's own verdict — never retried, never relabelled.
//
// **A review round names its own cause**: the step of the round that stopped tags its result — a red
// join or scoped pair `check`, a reviewer that did not finish `infra`, a refused attestation `attest` —
// so only a stop on a recorded finding counts as one (joshuafolkken/kit#4431). An untagged review stop
// stays a finding.
//
// **A merge wait that timed out is its own cause** (joshuafolkken/kit#5775): a relaunch waits the same
// timeout on the same blocked merge, so it parks at once rather than spending the stop cap.
//
// **A followup whose CI-infrastructure reruns ran out is its own cause** (joshuafolkken/kit#6848): it
// stops on `RERUNS_SPENT_MESSAGE`, a relaunch meets the same outage, so it parks at once like a timeout.
//
// **A head GitHub started no `pull_request` run for is its own cause** (joshuafolkken/kit#9360): the
// wait stops on `NoRunsError` after `followup` already pushed one new head, so it parks at once too.

const CAUSE = {
	FINDING: 'finding',
	INFRA: 'infra',
	CONFLICT: 'conflict',
	CHECK: 'check',
	AUTH: 'auth',
	ATTEST: 'attest',
	TIMEOUT: 'timeout',
	CI_INFRA: 'ci-infra',
	NO_RUNS: 'no-runs',
	// Set by the supervisor, never read off the output: a followup red on the same checks at the same head
	// as the stop before it (joshuafolkken/kit#9738).
	SAME_CHECKS: 'same-checks',
} as const

type Cause = (typeof CAUSE)[keyof typeof CAUSE]

const { STAGE } = run_ship_stage
const REVIEW_STAGES: ReadonlySet<Stage> = new Set([STAGE.REVIEW, STAGE.ROUND_TWO])
const INFRA_STAGES: ReadonlySet<Stage> = new Set([
	STAGE.SYNC,
	STAGE.COMMIT,
	STAGE.FOLLOWUP,
	STAGE.REPORT,
])
const INFRA_PATTERNS: ReadonlyArray<RegExp> = [
	/rate limit/iu,
	new RegExp(NO_CHECKS_MESSAGE, 'u'),
	new RegExp(UNREADABLE_COMMENTS_STOP, 'u'),
	/\b(?:ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND)\b/u,
	/socket hang up/iu,
	/could not resolve host/iu,
	/\bHTTP 50[234]\b/u,
]

function is_infra(output: string): boolean {
	return INFRA_PATTERNS.some((pattern) => pattern.test(output))
}

// A reviewer that could not authenticate is no finding: the review steps put `AUTH_FAILURE_NOTE` at the
// head of a stop line (`isolated reviewer failed: <note>` or `<note>`), and only there is it read — a
// finding that quotes the note mid-line stays a finding (joshuafolkken/kit#4216).
const AUTH_LINE = new RegExp(
	`^(?:isolated reviewer failed: (?:the broker answered a failure: )?)?${api_auth.AUTH_FAILURE_NOTE}`,
	'mu',
)

function is_review(stage: Stage): boolean {
	return REVIEW_STAGES.has(stage)
}

function review_cause(output: string, tagged: Cause = CAUSE.FINDING): Cause {
	return AUTH_LINE.test(output) ? CAUSE.AUTH : tagged
}

// What a stopped stage handed back: its output, the paths a stopped merge left unmerged, the kinds
// of the preconditions a stopped preflight found unmet, and the cause a review round tagged its stop with.
interface StoppedOutput {
	body: string
	// The standard output alone, read for the infrastructure in place of the body when present.
	out?: string
	conflicts?: ReadonlyArray<string>
	preconditions?: ReadonlyArray<string>
	// The path an `unpinned` precondition's stop took (joshuafolkken/kit#7552).
	unpinned?: UnpinnedStop
	cause?: Cause
}

const NO_OUTPUT: StoppedOutput = { body: '' }

// A failed stage's body also carries its stderr, where a poll warns of a transient rate limit it then
// recovered from — so the infrastructure is read on the standard output alone wherever the stage kept it.
function infra_text({ body, out = body }: StoppedOutput): string {
	return out
}

const FAILURE_LINE = new RegExp(`^${git_error.FAILURE_PREFIX} `, 'gmu')
const REPORTED_LINE = new RegExp(
	`^(?:${git_error.FAILURE_PREFIX}|${git_error.DETAILS_PREFIX}) (?<message>.*)$`,
	'gmu',
)

// The failure the stage ended on — the last `❌ Error:` line — and the cause logged under it: a caller
// that wraps a spent request (a merge whose read-back failed too, a timed-out exec) ends on its own
// message, with the request's beneath.
function final_failures(body: string): ReadonlyArray<string> {
	const last = [...body.matchAll(FAILURE_LINE)].at(-1)
	if (last === undefined) return []

	return [...body.slice(last.index).matchAll(REPORTED_LINE)].map(
		({ groups }) => groups?.['message'] ?? '',
	)
}

// A gh request transient to its last attempt notes so on stderr — gh's own transient verdict, never a
// second list of its errors (joshuafolkken/kit#5052). A caller may catch it and stop later on a red
// check, so the note counts only when it names the failure the stage ended on, or that failure's cause.
function is_spent_stop(body: string): boolean {
	return final_failures(body).some((message) => body.includes(gh_retry.spent_note(message)))
}

// Only the failure the stage ended on is read, so a poll that logged the text and recovered is no timeout.
function is_wait_timeout(body: string): boolean {
	return final_failures(body).includes(PR_CHECKS_TIMEOUT_MESSAGE)
}

// The message carries the spent reruns and the checks still failing after it, so it is matched as a prefix.
function is_reruns_spent(body: string): boolean {
	return final_failures(body).some((message) => message.startsWith(RERUNS_SPENT_MESSAGE))
}

// A head GitHub ran no `pull_request` run for, still none after `followup` pushed a new one.
function is_no_runs(body: string): boolean {
	return final_failures(body).some((message) => git_pr_checks_no_runs.is_no_runs_cause(message))
}

// The cause the stage's own last failure names — no relaunch clears any of them.
function ended_cause(body: string): Cause | undefined {
	if (is_wait_timeout(body)) return CAUSE.TIMEOUT
	if (is_reruns_spent(body)) return CAUSE.CI_INFRA

	return is_no_runs(body) ? CAUSE.NO_RUNS : undefined
}

function is_infra_stop(failed: StoppedOutput): boolean {
	return is_infra(infra_text(failed)) || is_spent_stop(failed.body)
}

// A gate an infrastructure stage ran itself tags its red as a check: its output is test output, where
// a title naming a rate limit is no outage (joshuafolkken/kit#4825).
function stage_cause(stage: Stage, failed: StoppedOutput): Cause {
	if (failed.cause === CAUSE.CHECK || !INFRA_STAGES.has(stage)) return CAUSE.CHECK
	const ended = ended_cause(failed.body)
	if (ended !== undefined) return ended

	return is_infra_stop(failed) ? CAUSE.INFRA : CAUSE.CHECK
}

function cause_of(stage: Stage, failed: StoppedOutput): Cause {
	const { body, conflicts, cause } = failed
	const reason = run_ship_stage.stop_reason(stage, conflicts)

	if (reason === run_ship_stage.CONFLICT) return CAUSE.CONFLICT
	if (is_review(stage)) return review_cause(body, cause)

	return stage_cause(stage, failed)
}

// Whether a finding decided the stop — false on any other stop, and on a review stop no finding decided
// (a red gate at the join, a reviewer that never answered).
function is_finding_stop(stage: Stage, cause: Cause): boolean {
	return is_review(stage) && cause === CAUSE.FINDING
}

// The kind of every blocking finding a review stop's output lists.
function findings_of(stage: Stage, cause: Cause, body: string): ReadonlyArray<string> {
	return is_finding_stop(stage, cause) ? run_ship_review.blocking_kinds(body) : []
}

// The CI checks a followup `check` stop's wait reported failed (joshuafolkken/kit#7333).
function checks_of(stage: Stage, cause: Cause, body: string): ReadonlyArray<string> {
	return stage === STAGE.FOLLOWUP && cause === CAUSE.CHECK
		? git_pr_checks_failed.names_of(body)
		: []
}

// The checks a followup `check` stop reported failed, each once and sorted, so two stops on the same
// red compare equal (joshuafolkken/kit#9738).
function failed_checks(stage: Stage, failed: StoppedOutput): ReadonlyArray<string> {
	const names = new Set(checks_of(stage, cause_of(stage, failed), failed.body))

	return [...names].toSorted((left, right) => left.localeCompare(right))
}

// Each finding that decided a review stop, whole, for the durable stop log (joshuafolkken/kit#4519).
function details_of(stage: Stage, failed: StoppedOutput = NO_OUTPUT): ReadonlyArray<StopFinding> {
	if (!is_finding_stop(stage, cause_of(stage, failed))) return []

	return run_ship_review.blocking_details(failed.body)
}

// A preflight stop's unmet preconditions and the path its `unpinned` one took (joshuafolkken/kit#7552).
function preflight_of({ preconditions, unpinned }: StoppedOutput): Partial<StopRecord> {
	return {
		...(preconditions !== undefined && { preconditions: [...preconditions] }),
		...(unpinned !== undefined && { unpinned }),
	}
}

// The lane ledger's record of one stop — the stage, its cause and, for a preflight, which
// preconditions were unmet, so `lane:stats` counts the one worth meeting before a ship
// (joshuafolkken/kit#4166); for a review, which kinds of finding stopped it (joshuafolkken/kit#4426);
// for a followup red on a check, which checks failed (joshuafolkken/kit#7333).
function record_of(issue: number, stage: Stage, failed: StoppedOutput = NO_OUTPUT): StopRecord {
	const { body, conflicts } = failed
	const cause = cause_of(stage, failed)
	const findings = findings_of(stage, cause, body)
	const checks = checks_of(stage, cause, body)

	return {
		issue,
		reason: run_ship_stage.stop_reason(stage, conflicts),
		cause,
		...preflight_of(failed),
		...(findings.length > 0 && { findings: [...findings] }),
		...(checks.length > 0 && { checks: [...checks] }),
	}
}

function is_park_cause(message: string): boolean {
	return is_blocked_cause(message) || git_pr_checks_no_runs.is_no_runs_cause(message)
}

// What a merge wait that timed out was still blocked on, as the failure's logged cause names it
// (`git-pr-checks-missing.ts` → `blocked_cause`), or the runless head it stopped on — the park's
// cause (joshuafolkken/kit#5780, joshuafolkken/kit#9360).
function blocked_cause_of(body: string): string | undefined {
	return final_failures(body).find((message) => is_park_cause(message))
}

const AT_ONCE_CAUSES: ReadonlySet<Cause> = new Set([CAUSE.TIMEOUT, CAUSE.CI_INFRA, CAUSE.NO_RUNS])

// Whether the stop parks at once: no relaunch clears it (joshuafolkken/kit#5775, #6848, #9360).
function parks_at_once(stage: Stage, failed: StoppedOutput): boolean {
	return AT_ONCE_CAUSES.has(cause_of(stage, failed))
}

const run_ship_stop_cause = {
	CAUSE,
	blocked_cause_of,
	cause_of,
	details_of,
	failed_checks,
	is_review,
	parks_at_once,
	record_of,
}

export type { Cause, StoppedOutput }
export { run_ship_stop_cause }
