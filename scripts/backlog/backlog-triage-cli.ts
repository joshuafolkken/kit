import { epic_blocked_by } from '#scripts/epic/epic-blocked-by'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { issue_cite, type CiteTarget } from '#scripts/issue/issue-cite'
import { NEEDS_DECISION_LABEL } from '#scripts/issue/issue-labels'
import { issue_number_shape } from '#scripts/issue/issue-number-shape'
import { issue_run_verdict } from '#scripts/issue/issue-run-verdict'
import { session_cite } from '#scripts/issue/session-cite'
import { session_language } from '#scripts/josh/session-language'
import { cli_entry } from '#scripts/lib/cli-entry'
import { cli_flags } from '#scripts/lib/cli-flags'
import { error_text } from '#scripts/lib/error-message'
import { run_park } from '#scripts/run/park/run-park'
import { backlog_triage_adopt } from './backlog-triage-adopt'
import { backlog_triage_adopt_all } from './backlog-triage-adopt-all'
import { backlog_triage_decision } from './backlog-triage-decision'
import { backlog_triage_filing } from './backlog-triage-filing'
import { backlog_triage_pass } from './backlog-triage-pass'
import { backlog_triage_unblock } from './backlog-triage-unblock'

// `josh backlog:triage --apply <N> [--lane | --solo] [--blocked-by <M> | --unblock <M>] --reason <text> [--clear]` —
// backlogrun's triage verdict on one issue in one call (joshuafolkken/kit#5636): the park taken off when
// `--clear` says its question is answered, the native `blocked-by` relation on `#M`
// (joshuafolkken/kit#5647) recorded or removed (joshuafolkken/kit#5818), the reason commented, then the
// run label — at least one of the relation and the label. The flags and the label write are
// `auto-ok:judge --apply`'s (`issue_run_verdict`); the clear is `run:park --clear`'s; the relation is
// `run:pause`'s (`epic_blocked_by`), so an epic tracking `#N` declares it too, and its removal drops
// that declaration (`backlog_triage_unblock`). `--adopt <k>` takes a park's option instead
// (`backlog_triage_adopt`, joshuafolkken/kit#6670); `--adopt-all <N>:<k>,…` takes several in one reply
// (`backlog_triage_adopt_all`, joshuafolkken/kit#9485).
//
// **The park comes off only on `--clear`**: an issue left for a person's judgement keeps
// `needs-decision`, so labelling it never lets `backlog:next` offer an unanswered question.
// **The relation lands before the comment**: it is the write an epic can refuse, and it reads back
// what is already recorded, so the comment never names a relation that was refused and a rerun after
// a later failure records nothing twice.
// **The reason lands before the label**, as `auto-ok:judge`'s judgement does: a label failing after the
// comment leaves the verdict on record for the re-run, never a label nobody can trace back.

const ARGV_OFFSET = 2
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const USAGE =
	'Usage: josh backlog:triage --pass [--exclude <N>] | --decide --defect yes|no|unknown --verification yes|no|unknown --every-run yes|no|unknown | --apply <N> [--lane | --solo --defect yes --verification yes --every-run yes] [--blocked-by <M>[,<M>…] | --unblock <M>] --reason <text> [--clear] | --apply <N> --adopt <k> --reason <text> [--done <text>] | --adopt-all <N>:<k>[,<N>:<k>…] --reason <text>'

const OPTIONS = {
	apply: { type: 'string' },
	...issue_run_verdict.RUN_LABEL_OPTIONS,
	'blocked-by': { type: 'string' },
	unblock: { type: 'string' },
	reason: { type: 'string' },
	clear: { type: 'boolean' },
} as const

interface TriageRequest {
	issue: string
	answers: Values
	run_label: string | undefined
	blockers: ReadonlyArray<string>
	unblock: string | undefined
	reason: string
	is_clearing: boolean
}

type Values = NonNullable<ReturnType<typeof cli_flags.values_of<typeof OPTIONS>>>

const BLOCKER_SEPARATOR = ','

// A `--blocked-by` or `--unblock` given has to name another issue.
function is_blocker_valid(issue: string, blocker: string | undefined): boolean {
	if (blocker === undefined) return true

	return issue_number_shape.is_issue_number(blocker) && blocker !== issue
}

// joshuafolkken/kit#10062: `--blocked-by` takes several issues at once, comma-separated.
function blockers_of(values: Values): Array<string> {
	return values['blocked-by']?.split(BLOCKER_SEPARATOR).map((blocker) => blocker.trim()) ?? []
}

function invalid_blocker(issue: string, values: Values): string | undefined {
	return blockers_of(values).find((blocker) => !is_blocker_valid(issue, blocker))
}

function blocker_problem_text(issue: string, blocker: string): string {
	const problem = blocker === issue ? 'is the issue itself' : 'is not an issue number'

	return `--blocked-by: "${blocker}" ${problem}`
}

// The refusal naming the `--blocked-by` value that is no other issue, or `undefined`.
function blocker_refusal(argv: ReadonlyArray<string>): string | undefined {
	const values = cli_flags.values_of(argv, OPTIONS)
	if (values === undefined) return undefined
	const issue = values.apply ?? ''
	const blocker = invalid_blocker(issue, values)

	return blocker === undefined ? undefined : blocker_problem_text(issue, blocker)
}

// `--unblock` also takes `owner/repo#N`, the upstream Issue an interrupt recorded (joshuafolkken/kit#7695).
function target_of(issue: string): CiteTarget {
	return issue_cite.parse_target(issue, undefined) ?? { number: issue, repo: undefined }
}

function is_unblock_valid(issue: string, unblock: string | undefined): boolean {
	if (unblock === undefined) return true

	return target_of(unblock).repo !== undefined || is_blocker_valid(issue, unblock)
}

// One relation change at most: recording and removing in one call is no answer.
function is_relation_valid(issue: string, values: Values): boolean {
	const { 'blocked-by': blocker, unblock } = values

	if (blocker !== undefined && unblock !== undefined) return false

	return invalid_blocker(issue, values) === undefined && is_unblock_valid(issue, unblock)
}

// `--lane` with `--solo` is no answer, even beside a valid relation.
function is_flags_valid(issue: string, values: Values): boolean {
	return is_relation_valid(issue, values) && !(values.lane === true && values.solo === true)
}

function has_relation(values: Values): boolean {
	return values['blocked-by'] !== undefined || values.unblock !== undefined
}

function is_verdict_invalid(run_label: string | undefined, values: Values): boolean {
	return run_label === undefined && (values.solo === true || !has_relation(values))
}

// The verdict needs a run label, a relation change, or both.
function verdict_request(issue: string, values: Values, reason: string): TriageRequest | undefined {
	if (!is_flags_valid(issue, values)) return undefined

	const run_label = issue_run_verdict.run_label_of(values)

	return is_verdict_invalid(run_label, values)
		? undefined
		: {
				issue,
				answers: values,
				run_label,
				blockers: blockers_of(values),
				unblock: values.unblock,
				reason,
				is_clearing: values.clear === true,
			}
}

function labelled_request(issue: string, values: Values): TriageRequest | undefined {
	const reason = values.reason?.trim() ?? ''

	return reason === '' ? undefined : verdict_request(issue, values, reason)
}

function request_of(values: Values): TriageRequest | undefined {
	const issue = values.apply ?? ''

	return issue_number_shape.is_issue_number(issue) ? labelled_request(issue, values) : undefined
}

function parse_request(argv: ReadonlyArray<string>): TriageRequest | undefined {
	const values = cli_flags.values_of(argv, OPTIONS)

	return values === undefined ? undefined : request_of(values)
}

function refused(issue: string, problem: string): number {
	console.error(`${session_cite.issue(issue)}: ${problem}`)

	return FAILURE_EXIT_CODE
}

// `run:park --clear`'s writes for a decision — the record and `needs-decision`; a triage verdict lifts
// no `run:stalled`. Its CLI is not imported, since a module with a main guard is never imported
// (`main-guard-boundary.test.ts`).
async function clear_park(request: TriageRequest, directory: string): Promise<boolean> {
	if (!request.is_clearing) return true

	run_park.clear(request.issue, directory)

	return await git_gh_issue_write.issue_clear_label(request.issue, NEEDS_DECISION_LABEL)
}

// The verdict's parts in one line: the run label, then the relation change — whichever were given.
// `cite` names the blocker for where the line lands: the comment GitHub links, or the session.
function verdict_of(request: TriageRequest, cite: (issue: string) => string): string {
	const { run_label, blockers, unblock } = request
	const label_part = run_label === undefined ? [] : [`\`${run_label}\``]
	const blocker_part =
		blockers.length === 0
			? []
			: [`blocked by ${blockers.map((blocker) => cite(blocker)).join(', ')}`]
	const unblock_part = unblock === undefined ? [] : [`unblocked from ${cite(unblock)}`]

	return [...label_part, ...blocker_part, ...unblock_part].join(' · ')
}

// The comment's lead follows the session language; the verdict and the answers line stay English,
// since the session line and `issue:file` share them.
const ENGLISH_TRIAGED_BY = 'triaged by backlogrun'
const JAPANESE_TRIAGED_BY = 'backlogrun によるトリアージ'

function triaged_by(): string {
	const { lang } = session_language.resolve_session_lang()

	return session_language.is_japanese(lang) ? JAPANESE_TRIAGED_BY : ENGLISH_TRIAGED_BY
}

function github_cite(issue: string): string {
	const { number, repo } = target_of(issue)

	return issue_cite.plain_for('github', number, repo)
}

function session_issue(issue: string): string {
	const { number, repo } = target_of(issue)

	return session_cite.issue(number, undefined, repo)
}

async function comment(request: TriageRequest): Promise<boolean> {
	try {
		await git_gh_command.issue_comment(
			request.issue,
			issue_run_verdict.comment_with_answers(
				`${triaged_by()}: ${verdict_of(request, github_cite)}\n\n${request.reason}`,
				request.answers,
			),
		)

		return true
	} catch {
		return false
	}
}

// The relation write's rejection as the problem, `failure` naming it.
async function relation_problem(
	write: Promise<unknown>,
	failure: string,
): Promise<string | undefined> {
	try {
		await write

		return undefined
	} catch (error) {
		return `${failure}: ${error_text.message_of(error)}`
	}
}

// Each blocker in turn, stopping at the first refused — a rerun records nothing twice.
async function record_blockers(
	issue: string,
	[blocker, ...rest]: ReadonlyArray<string>,
): Promise<string | undefined> {
	if (blocker === undefined) return undefined
	const problem = await relation_problem(
		epic_blocked_by.record({ issue, prerequisite: blocker }),
		`could not record blocked by ${session_cite.issue(blocker)}`,
	)

	return problem ?? (await record_blockers(issue, rest))
}

// The problem, or `undefined` once the relation is recorded or removed (or neither was asked for).
async function change_relation(request: TriageRequest): Promise<string | undefined> {
	const { issue, blockers, unblock } = request

	if (blockers.length > 0) return await record_blockers(issue, blockers)
	if (unblock === undefined) return undefined

	return await relation_problem(
		backlog_triage_unblock.remove({ issue, prerequisite: unblock }),
		`could not remove blocked by ${session_issue(unblock)}`,
	)
}

// The relation, the comment, then the label — the problem of the first that fails, or `undefined`.
async function write_verdict(request: TriageRequest): Promise<string | undefined> {
	const { issue, run_label } = request
	const link_problem = await change_relation(request)

	if (link_problem !== undefined) return link_problem

	if (!(await comment(request))) return 'could not comment the reason'

	return await issue_run_verdict.apply_labels(issue, run_label === undefined ? [] : [run_label])
}

// A prepared `--blocked-by` with no recorded plan is refused before any write (joshuafolkken/kit#8222).
async function blocker_problem({ blockers }: TriageRequest): Promise<string | undefined> {
	const problems = await Promise.all(
		blockers.map(async (blocker) => await backlog_triage_filing.prepared_problem(blocker)),
	)

	return problems.find((problem) => problem !== undefined)
}

// Each prepared blocker's publication in turn: two in one epic never publish it at once.
async function publications([blocker, ...rest]: ReadonlyArray<string>): Promise<
	ReadonlyArray<string>
> {
	if (blocker === undefined) return []
	const published = await backlog_triage_filing.publish_after(blocker)
	const later = await publications(rest)

	return published === undefined ? later : [published, ...later]
}

// The verdict line, with each prepared blocker's publication once the wait is recorded.
async function verdict_line(request: TriageRequest): Promise<string> {
	const head = `triage ${session_cite.issue(request.issue)} — ${verdict_of(request, session_issue)}`

	return [head, ...(await publications(request.blockers))].join(' · ')
}

async function triage(request: TriageRequest, directory: string): Promise<number> {
	const { issue } = request
	const blocked = await blocker_problem(request)

	if (blocked !== undefined) return refused(issue, blocked)
	if (!(await clear_park(request, directory))) return refused(issue, 'could not clear the park')

	const problem = await write_verdict(request)

	if (problem !== undefined) return refused(issue, problem)

	console.info(await verdict_line(request))

	return SUCCESS_EXIT_CODE
}

// One issue's verdict, or with `--adopt` the park option a parent takes.
async function apply(argv: ReadonlyArray<string>, directory: string): Promise<number> {
	if (argv.includes(backlog_triage_adopt.FLAG)) {
		return await backlog_triage_adopt.run(argv, directory)
	}

	const request = parse_request(argv)

	if (request !== undefined) return await triage(request, directory)

	const refusal = blocker_refusal(argv)

	if (refusal !== undefined) console.error(refusal)
	console.error(USAGE)

	return FAILURE_EXIT_CODE
}

async function run(
	argv: ReadonlyArray<string>,
	directory: string = process.cwd(),
): Promise<number> {
	if (argv[0] === '--pass') return await backlog_triage_pass.run(argv.slice(1))
	if (argv[0] === '--decide') return backlog_triage_decision.run(argv.slice(1))

	if (argv.includes(backlog_triage_adopt_all.FLAG)) {
		return await backlog_triage_adopt_all.run(argv, directory)
	}

	return await apply(argv, directory)
}

// `process.exitCode` rather than `process.exit()`, so the report on standard output drains first.
async function main(argv: ReadonlyArray<string>): Promise<void> {
	process.exitCode = await run(argv)
}

const backlog_triage_cli = { USAGE, run }

if (cli_entry.is_main(import.meta.url)) await main(process.argv.slice(ARGV_OFFSET))

export { backlog_triage_cli }
