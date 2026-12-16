#!/usr/bin/env tsx
import { design_consultation } from '#scripts/agent/design-consultation'
import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { issue_comment_cli, type CommentRequest } from '#scripts/issue/issue-comment-cli'
import { NEEDS_DECISION_LABEL, RUN_STALLED_LABEL } from '#scripts/issue/issue-labels'
import { issue_number_shape } from '#scripts/issue/issue-number-shape'
import { issue_outcome } from '#scripts/issue/issue-outcome'
import { issue_state_cli } from '#scripts/issue/issue-state-cli'
import { session_cite } from '#scripts/issue/session-cite'
import { lane_plan } from '#scripts/lane/lane-plan'
import { cli_entry } from '#scripts/lib/cli-entry'
import { cli_flags } from '#scripts/lib/cli-flags'
import { review_final_round } from '#scripts/review/review-final-round'
import { run_step_section } from '#scripts/run/step/run-step-section'
import { run_park } from './run-park'
import { run_park_answered, type ParkCheck } from './run-park-answered'
import { run_park_body } from './run-park-body'
import { run_park_escalate } from './run-park-escalate'
import { run_park_outcome } from './run-park-outcome'
import { run_park_post_merge } from './run-park-post-merge'
import { run_park_release } from './run-park-release'
import { run_park_self_decided } from './run-park-self-decided'
import { run_park_write } from './run-park-write'

// `josh run:park <N> --body-file <path>` — park a lane child for a person's decision in one call: the
// question as a comment, `needs-decision`, and the local record the `lane-park` guard reads.
// `josh run:park <N> --clear` takes the park (`needs-decision`, `run:stalled`) back off once the decision
// is recorded or the cause fixed.
// `josh run:park <N> --escalate "<reason>"` parks a worker that needs a stronger profile
// (`run-park-escalate.ts`).
//
// **The park was two hand-typed commands, and a child could stop after either one**
// (joshuafolkken/kit#4132). One call writes both, and only a park that has both is recorded, so the
// guard falls silent on exactly the child that left a question behind.
//
// **Every parked ending owes the release, so the park runs it** (joshuafolkken/kit#5737): once the
// label and the comment are on, `run_park_release` drops the hold and `in-progress`. A failed release
// keeps the park.
//
// **A park from inside a lane names the lane it keeps** (joshuafolkken/kit#5840): `run_park_lane`
// appends the lane directory, the held seat and the `lane:close` hint to the comment.
//
// **A released park prints the section it follows** (joshuafolkken/kit#5842), through
// `run_step_section.print_once`: "park and continue" for the parent, the park-then-stop for a lane child.

const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const CLEAR_FLAG = '--clear'
const USAGE = `Usage: josh run:park <issue-number> --body-file <path> --outcome "<next action>" | <issue-number> ${CLEAR_FLAG} | <issue-number> ${run_park_escalate.ESCALATE_FLAG} "<reason>"\n\n${run_park_body.FORMAT}\n\n${issue_outcome.NEXT_FORMAT}`
const CLEAR_OPTIONS = { clear: { type: 'boolean' } } as const
const CLEARED_LABELS = [NEEDS_DECISION_LABEL, RUN_STALLED_LABEL]

function clear_issue(argv: ReadonlyArray<string>): string | undefined {
	const parsed = cli_flags.arguments_of(argv, CLEAR_OPTIONS)

	if (parsed === undefined) return undefined

	return issue_number_shape.single_of(parsed.positionals)
}

// A released park prints what its caller does next, once per session.
async function release(issue_number: string, directory: string): Promise<number> {
	const exit_code = await run_park_release.release(issue_number)

	if (exit_code !== SUCCESS_EXIT_CODE) return exit_code

	return run_step_section.print_once(run_step_section.PARK, directory)
}

// **A park names its next action** (joshuafolkken/kit#7850): `--outcome` becomes the
// `josh:outcome` marker the board's 💤 row reads, so a park without one in the next-action shape is
// refused before any write.
function is_next_missing(body: string): boolean {
	if (issue_outcome.next_of(body) !== undefined) return false

	console.error(`Park refused: --outcome needs the next action.\n${issue_outcome.NEXT_FORMAT}`)

	return true
}

// **A park's options are weighed by the `design-consultant` unit** (joshuafolkken/kit#9546): a body the
// session did not consult on, or without the unit's conclusion line, is refused before any write.
function is_not_consulted(body: string): boolean {
	const refusal = design_consultation.refusal_of('park', body)

	if (refusal === undefined) return false

	console.error(refusal)

	return true
}

// **A yielded issue is not parked** (joshuafolkken/kit#9766): its kept lane resumes once the holder
// ends, and a park would hand that resume to a person.
function is_yield_refused(issue_number: string, directory: string): boolean {
	if (!lane_plan.is_yielded(Number(issue_number), directory)) return false

	console.error(
		`Park refused: ${session_cite.issue(issue_number)} yielded its lane, which resumes once the holding lane ends. End the session, and write the remaining work notes as a plain Issue comment.`,
	)

	return true
}

// The body's own refusals, in order: the schema, the next action, the outcome, a pick the child decides
// itself, the consultation — so a self-decided park spends no consultation (joshuafolkken/kit#9588).
function is_body_refused(issue_number: string, body: string): boolean {
	return (
		run_park_write.is_refused(body) ||
		is_next_missing(body) ||
		run_park_outcome.is_refused(body) ||
		run_park_self_decided.is_refused(issue_number, body) ||
		is_not_consulted(body)
	)
}

// **A park asks only what the Issue has not answered** (joshuafolkken/kit#6531): after the schema,
// `run_park_answered` judges the question against the Issue before any write. A visual-check park
// on an issue that declares a post-merge check is refused first (`run_park_post_merge`,
// joshuafolkken/kit#8503).
async function stop_of(request: CommentRequest, directory: string): Promise<ParkCheck> {
	const { body } = request

	if (
		is_yield_refused(request.issue_number, directory) ||
		is_body_refused(request.issue_number, body) ||
		(await run_park_post_merge.is_refused(request.issue_number, body))
	) {
		return { exit_code: FAILURE_EXIT_CODE }
	}

	return await run_park_answered.refusal_of(request.issue_number, request.body, directory)
}

async function park(request: CommentRequest, directory: string): Promise<number> {
	const stop = await stop_of(request, directory)

	if (stop !== undefined && 'exit_code' in stop) return stop.exit_code

	const noted = stop === undefined ? request.body : `${request.body}\n\n${stop.note}`
	const body = design_consultation.marked('park', noted)
	const is_parked = await run_park_write.write({ ...request, body }, directory)

	return is_parked ? await release(request.issue_number, directory) : FAILURE_EXIT_CODE
}

// Only an owner's answer — `needs-decision` on the Issue — grants the extra final round; a cleared
// `run:stalled` answers nothing (joshuafolkken/kit#9807). An unreadable Issue reads as answered, as before.
async function is_answered(issue_number: string): Promise<boolean> {
	const read = await issue_state_cli.read_issue(issue_number)

	return read.kind !== 'state' || read.state.labels.includes(NEEDS_DECISION_LABEL)
}

// **The record goes whatever the label answers**: the decision is a person's and already made, so a
// guard reading a stale park would only stay silent on the child's next stop. **The owner's answer also
// grants one more final review round** where both were spent (joshuafolkken/kit#9267). **It takes
// `run:stalled` off too** (joshuafolkken/kit#9807): a consultation session has no other josh command for it.
async function clear(issue_number: string, directory: string): Promise<number> {
	run_park.clear(issue_number, directory)
	if (await is_answered(issue_number)) review_final_round.grant(Number(issue_number), directory)
	const results = await Promise.all(
		CLEARED_LABELS.map(
			async (label) => await git_gh_issue_write.issue_clear_label(issue_number, label),
		),
	)
	const is_cleared = results.every(Boolean)

	console.info(`park ${session_cite.issue(issue_number)} — cleared: ${String(is_cleared)}`)

	return is_cleared ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE
}

async function run_clear(argv: ReadonlyArray<string>, directory: string): Promise<number> {
	const issue_number = clear_issue(argv)

	if (issue_number !== undefined) return await clear(issue_number, directory)

	console.error(USAGE)

	return FAILURE_EXIT_CODE
}

// **A worker's escalation is a mechanical stop, not a question** (joshuafolkken/kit#7356): no
// decision schema, the same release.
async function run_escalate(argv: ReadonlyArray<string>, directory: string): Promise<number> {
	const issue_number = await run_park_escalate.park(argv, directory, USAGE)

	return issue_number === undefined ? FAILURE_EXIT_CODE : await release(issue_number, directory)
}

async function run(
	argv: ReadonlyArray<string>,
	directory: string = process.cwd(),
): Promise<number> {
	if (argv.includes(CLEAR_FLAG)) return await run_clear(argv, directory)
	if (run_park_escalate.is_requested(argv)) return await run_escalate(argv, directory)

	const request = issue_comment_cli.resolve_request(argv, USAGE)

	return request === undefined ? FAILURE_EXIT_CODE : await park(request, directory)
}

async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const run_park_cli = { USAGE, run }

if (cli_entry.is_main(import.meta.url)) await main(cli_entry.command_arguments())

export { run_park_cli }
