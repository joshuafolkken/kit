import { cost_blocks } from '#scripts/cost-runtime/cost-blocks'
import { issue_number_shape } from '#scripts/issue/issue-number-shape'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { time_shell } from '#scripts/time-runtime/time-shell'
import { tail_commands } from './tail-commands'

// The stand-down that keeps the `issue-comments` rule from refusing a body read the run has already
// earned. The rule exists so a run reads an Issue's comments before building
// on its body — but a run that already read them, and later reads the body again (a post-merge state
// check, a re-read), was refused a second time for a read it had already made. **The delivery path
// sees only the raw transcript tail** — `delivered-rules.ts` names the reason the run's own calls are
// not handed to it — so the earlier read is recovered by parsing that tail here, the same way
// `time-batch-guard.ts` parses it, rather than from a call array that does not reach delivery.
//
// **It reads comments in the josh spelling too.** `pnpm josh issue:read <N>` prints the body and every
// comment in one call, so a run that opened an Issue with it has read the comments as surely as one
// that passed `--comments` — and that spelling is the one the workflow itself reaches for, so leaving
// it out would refuse the reader that obeyed the rule most directly. **`run:entry <N>` and `run:prep <N>`
// count the same way**: both print the bundled report that carries the body and every comment, and a
// run that opened with one was refused for a read it had made (joshuafolkken/kit#3875).

// The path segment `…/issues/<N>` and `…/issues/<N>/comments` both name the Issue in the same capture.
const ISSUE_PATH_NUMBER = /issues\/(\d+)/gu
// The positional after `gh issue view`, past any flags that precede it.
const ISSUE_VIEW_NUMBER = /\bissue\s+view\s+(?:-{1,2}\S+\s+)*(\d+)/u
// The run of numbers a josh comment-reading command takes as its positional arguments.
const ISSUE_READ_ARGUMENTS = /\b(?:issue:read|run:entry|run:prep)\b([\s\d]*)/u

// A command that prints an Issue's comments: the comments endpoint, `gh issue view … --comments`, or
// a josh command that reads body and comments together.
const COMMENTS_ENDPOINT = /issues\/\d+\/comments\b/u
const VIEW_WITH_COMMENTS = /\bissue\s+view\b[^\n]*--comments\b/u
const ISSUE_READ_COMMAND = /\b(?:issue:read|run:entry|run:prep)\b/u
// `issue:read --json <fields>` prints only the fields it names (joshuafolkken/kit#9781), so it reads
// the comments only when `comments` is one of them.
const ISSUE_READ_JSON_FIELDS = /\bissue:read\b[^\n]*--json[\s=]+['"]?([\w,]+)/u
const COMMENTS_FIELD = 'comments'

function add_issue_read_numbers(command: string, numbers: Set<number>): void {
	const match = ISSUE_READ_ARGUMENTS.exec(command)

	if (match === null) return

	const tokens = (match[1] ?? '').split(/\s+/u)

	for (const token of tokens) {
		if (issue_number_shape.ISSUE_NUMBER_PATTERN.test(token)) numbers.add(Number(token))
	}
}

// Every Issue number a command names, across the three read spellings the refusal covers.
function issue_numbers_of(command: string): Set<number> {
	const numbers = new Set<number>()

	for (const match of command.matchAll(ISSUE_PATH_NUMBER)) numbers.add(Number(match[1]))

	const view = ISSUE_VIEW_NUMBER.exec(command)

	if (view !== null) numbers.add(Number(view[1]))

	add_issue_read_numbers(command, numbers)

	return numbers
}

function projects_without_comments(command: string): boolean {
	const fields = ISSUE_READ_JSON_FIELDS.exec(command)?.[1]

	if (fields === undefined) return false

	return !fields.split(',').includes(COMMENTS_FIELD)
}

function fetches_comments(command: string): boolean {
	return (
		COMMENTS_ENDPOINT.test(command) ||
		VIEW_WITH_COMMENTS.test(command) ||
		(ISSUE_READ_COMMAND.test(command) && !projects_without_comments(command))
	)
}

function reads_target_comments(command: string, target: Set<number>): boolean {
	if (!fetches_comments(command)) return false

	for (const number of issue_numbers_of(command)) {
		if (target.has(number)) return true
	}

	return false
}

// **Whether the run has already read the comments of the Issue this body read targets.** The tail is
// scanned for a prior read of the same number, so a body read that names no Issue — and a run with no
// earlier comment read — both answer false and are refused exactly as before.
function already_read_comments_for(tail: string, command: string): boolean {
	const target = issue_numbers_of(command)

	if (target.size === 0) return false

	return tail_commands
		.prior_bash_commands(tail)
		.some((prior) => reads_target_comments(prior, target))
}

// The `already_satisfied` predicate wired onto the issue-comments row of `delivered-rules.ts`: this
// call's command against the tail, once the same tool-name gate `on_bash_command` applies has passed.
function already_read_for_call(tail: string, call: GuardedCall): boolean {
	if (call.name !== cost_blocks.BASH_TOOL) return false

	return already_read_comments_for(tail, time_shell.bash_command(call.input))
}

const prior_comment_read = {
	already_read_comments_for,
	already_read_for_call,
	fetches_comments,
	issue_numbers_of,
}

export { prior_comment_read }
