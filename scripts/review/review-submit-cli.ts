#!/usr/bin/env tsx
import { readFileSync } from 'node:fs'
import { text } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_session_broker } from '#scripts/lane/lane-session-broker'
import { run_ship_review } from '#scripts/run/ship/run-ship-review'
import { review_attest } from './review-attest'
import { review_lint } from './review-lint'
import { review_round } from './review-round'
import { review_submit_args, type Submission } from './review-submit-args'

// `josh review:submit` — the one write path for a ship reviewer's findings (joshuafolkken/kit#4799).
// The reviewer pipes its findings here on stdin, and this command writes them to the slot's findings
// file under the same key the supervisor reads it by (`run-ship-reviewer.ts`), so no path is ever
// copied out of a prompt. A line outside the `review:record` grammar is refused before anything is
// written, while the reviewer can still fix it.
//
// **A clean review is said with `--none`, never with empty stdin**: a reviewer that forgot the pipe,
// or ran on a terminal, sends nothing, and reading that as clean would lose every finding it had.
// `--none` reads no stdin at all (joshuafolkken/kit#6204): an agent's shell leaves stdin open without
// end, and waiting for that end hung a clean submission.
//
// **`--review <file>` lints the reviewer's markdown review in the same call** (joshuafolkken/kit#5627):
// a grammar refusal and the rubric's format violations come back together, and nothing is written
// while either stands, so the reviewer fixes both before one re-run rather than one call each.

const ARGV_OFFSET = 2
const NONE_FLAG = '--none'
const USAGE = `Usage: josh review:submit [--interaction] [--review <absolute-path> [--round <${review_round.ROUND_CHOICES}>]] < findings | josh review:submit [--interaction] [--review <absolute-path> [--round <${review_round.ROUND_CHOICES}>]] --none`
const EMPTY_NOTE = `nothing written — no findings on stdin; a review with none passes ${NONE_FLAG}`
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1

function read_review(path: string): string | undefined {
	try {
		return readFileSync(path, 'utf8')
	} catch {
		return undefined
	}
}

// The rubric's format violations of the `--review` file, headed by what they refuse; empty on a pass.
function lint_refusal(review: Submission['review']): ReadonlyArray<string> {
	if (review === undefined) return []

	const markdown = read_review(review.path)
	if (markdown === undefined) return [`nothing written — cannot read the review at ${review.path}`]

	const failures = review_lint.failures(markdown, review.round)
	if (failures.length === 0) return []

	return [`nothing written — the review at ${review.path} breaks the rubric's format:`, ...failures]
}

function grammar_refusal(findings: string): string | undefined {
	const verdict = run_ship_review.read_verdict(findings)

	return verdict.kind === run_ship_review.VERDICT.INVALID
		? `nothing written — ${verdict.note}`
		: undefined
}

// The refusal for empty stdin without `--none`, or for a line outside the grammar.
function refusal_of(submission: Submission, findings: string): string | undefined {
	if (submission.is_none) return undefined

	return findings.trim() === '' ? EMPTY_NOTE : grammar_refusal(findings)
}

// A code review linted against a round the last code brief did not stamp is refused here, at submit
// time, rather than by `wip:verdict` later (joshuafolkken/kit#9892). The round is only read, never
// recorded: the brief stays its one source (joshuafolkken/kit#6372).
function round_refusal(submission: Submission): string | undefined {
	const { review, slot } = submission
	if (review === undefined || slot !== review_attest.REVIEW_SLOT.CODE) return undefined

	const round = review_round.current(PROJECT_ROOT)

	return String(review.round) === round
		? undefined
		: `nothing written — ${review_round.mismatch_note(round)}`
}

function refusals_of(submission: Submission, findings: string): ReadonlyArray<string> {
	const refusals = [refusal_of(submission, findings), round_refusal(submission)].filter(
		(refusal) => refusal !== undefined,
	)

	return [...refusals, ...lint_refusal(submission.review)]
}

function write(submission: Submission, findings: string): string {
	const { slot, is_none } = submission
	const target = lane_session_broker.review_paths(PROJECT_ROOT, slot).findings

	stamp_file.write_text_stamp(target, is_none ? '' : findings)

	return is_none
		? `the ${slot} review is submitted with no findings.`
		: `the ${slot} review's findings are submitted.`
}

function run(argv: ReadonlyArray<string>, findings: string): number {
	const submission = review_submit_args.submission_of(argv)
	const refusals = submission === undefined ? [USAGE] : refusals_of(submission, findings)

	if (submission === undefined || refusals.length > 0) {
		console.error(refusals.join('\n'))

		return FAILURE_EXIT_CODE
	}

	console.info(write(submission, findings))

	return SUCCESS_EXIT_CODE
}

// Stdin is read only when it can carry findings `run` would write: not under `--none`, not on a
// terminal, and not for arguments `run` refuses before reading them.
async function findings_of(
	argv: ReadonlyArray<string>,
	input: NodeJS.ReadableStream & { isTTY?: boolean },
): Promise<string> {
	const submission = review_submit_args.submission_of(argv)

	if (submission === undefined || submission.is_none || input.isTTY === true) return ''

	return await text(input)
}

async function main(): Promise<number> {
	const argv = process.argv.slice(ARGV_OFFSET)

	return run(argv, await findings_of(argv, process.stdin))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main()

const review_submit_cli = { EMPTY_NOTE, USAGE, findings_of, run }

export { review_submit_cli }
