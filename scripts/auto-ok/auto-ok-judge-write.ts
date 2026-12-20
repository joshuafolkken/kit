import { git_gh_command } from '#scripts/gh/git-gh-command'
import { issue_label_schema } from '#scripts/git/git-schemas'
import { parse_json_object_or_undefined } from '#scripts/git/parse-json-array'
import { issue_auto_ok, type AutoOkDecision } from '#scripts/issue/issue-auto-ok'
import { issue_body_keys } from '#scripts/issue/issue-body-keys'
import { AUTO_OK_LABEL, has_label_name } from '#scripts/issue/issue-labels'
import { issue_publication_state } from '#scripts/issue/issue-publication-state'
import { issue_run_verdict, type RunLabelFlags } from '#scripts/issue/issue-run-verdict'
import { session_cite } from '#scripts/issue/session-cite'
import { session_language } from '#scripts/josh/session-language'
import { z } from 'zod'
import { auto_ok_judge } from './auto-ok-judge'
import { auto_ok_judge_lift } from './auto-ok-judge-lift'

// The writing half of `josh auto-ok:judge`: the agent's judgement of one open issue, recorded on it.
//
// **An applied judgement still passes the mechanical exclusions** — `issue_auto_ok.exclusion_of` is
// re-read against the labels as they stand, so a label added since the listing refuses the write
// rather than racing it — bar a filing's `run:manual` whose constraint section is gone, which is
// lifted (`auto-ok-judge-lift.ts`). **The judgement comment lands before the labels**: a re-run skips an issue
// that already carries `auto-ok`, so a comment failing after the labels would never be retried, while
// a label failing after the comment leaves `auto-ok` off and the issue open to an explicit
// `--apply <N>` — the refusal names it, since the listing reads the comment as judged. **The
// run label lands before `auto-ok`**, so the pool never holds an opted-in issue that `backlog:next`
// would withhold as untriaged. Both answers leave the judgement comment the next listing reads as the
// record; an applied one writes nothing to the run board, which shows the issue once it is dispatched
// (joshuafolkken/kit#4133).

const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const UNREADABLE = 'the issue could not be read'
const CLOSED_STATE = 'CLOSED'
// The judgement comment is already posted, so the listing will not offer the issue again.
const RETRY_HINT = 're-run `pnpm josh auto-ok:judge --apply <N>` to finish it'

// Read at use, not import: the session language may change after import (joshuafolkken/kit#9800).
function judgement_needed_problem(): string {
	return `the body declares a person's judgement is needed; once the judgement is recorded, rewrite the declaration to \`${issue_body_keys.line('judgement', 'not_needed')}\` and the next listing reads the issue again`
}

const issue_schema = z.object({
	state: z.string().nullish(),
	labels: z.array(issue_label_schema),
	body: z.string().nullish(),
})

interface IssueRead {
	is_closed: boolean
	labels: ReadonlyArray<string>
	body: string
}

async function read_issue(issue: string): Promise<IssueRead | undefined> {
	const raw = await git_gh_command.issue_get_labels_and_body(issue)
	const parsed = raw === undefined ? undefined : parse_json_object_or_undefined(raw, issue_schema)

	if (parsed === undefined) return undefined

	return {
		is_closed: parsed.state === CLOSED_STATE,
		labels: parsed.labels.map((label) => label.name),
		body: parsed.body ?? '',
	}
}

// Why an apply has nothing to write: a closed issue is past the pool, and one already opted in was
// judged once — writing again would repeat the comment (joshuafolkken/kit#4097).
function settled_of(read: IssueRead): string | undefined {
	if (read.is_closed) return 'the issue is closed'

	return has_label_name(read.labels, AUTO_OK_LABEL)
		? `\`${AUTO_OK_LABEL}\` is already applied`
		: undefined
}

// The comment carries `comment_reason`, which may be in the session language; standard output keeps
// the English `decision` (joshuafolkken/kit#7707).
async function record(
	issue: string,
	decision: AutoOkDecision,
	body: string,
	comment_reason: string,
): Promise<number> {
	const commented = { ...decision, reason: comment_reason }

	try {
		await git_gh_command.issue_comment(issue, auto_ok_judge.comment_of(commented, body))
	} catch {
		console.error(`could not comment the judgement on ${session_cite.issue(issue)}`)

		return FAILURE_EXIT_CODE
	}

	console.info(issue_auto_ok.line_of(decision))

	return SUCCESS_EXIT_CODE
}

// The applied judgement's reason; the `solo-run answers:` line `comment_with_answers` adds stays English.
function applied_reason(run_label: string, answers: RunLabelFlags, is_japanese: boolean): string {
	const reason = is_japanese
		? `backlogrun が判定: 除外条件に当たらず、人の判断も要らない（${run_label}）`
		: `judged by backlogrun: no exclusion holds and no person's judgement is needed (${run_label})`

	return issue_run_verdict.comment_with_answers(reason, answers)
}

function refused(issue: string, problem: string): number {
	console.error(`${session_cite.issue(issue)}: ${problem}`)

	return FAILURE_EXIT_CODE
}

// Why the issue cannot be opted in as it reads now: the mechanical exclusions, then the body's
// declaration that a person's judgement is needed — the reading a filing is judged by
// (joshuafolkken/kit#7856).
function refusal_of(read: IssueRead): string | undefined {
	const exclusion =
		issue_auto_ok.exclusion_of(read.labels) ?? issue_auto_ok.user_constraint_of(read.body)

	if (exclusion !== undefined) return issue_auto_ok.line_of(exclusion)

	return issue_auto_ok.declares_judgement_needed(read.body) ? judgement_needed_problem() : undefined
}

// The refusal, judged with a filing's `run:manual` lifted; the label comes off only once nothing else
// refuses, and before any other write, so a failure leaves the issue as it was read.
async function opt_in_problem(issue: string, read: IssueRead): Promise<string | undefined> {
	const lift = await auto_ok_judge_lift.lift_of(issue, read.labels, read.body)

	if (lift.problem !== undefined) return lift.problem

	const refusal = refusal_of({ ...read, labels: lift.labels })

	if (refusal !== undefined || !lift.is_lifted) return refusal

	return await auto_ok_judge_lift.remove(issue)
}

async function apply_to(
	issue: string,
	run_label: string,
	read: IssueRead,
	answers: RunLabelFlags,
): Promise<number> {
	const refusal = await opt_in_problem(issue, read)

	if (refusal !== undefined) return refused(issue, refusal)

	const { lang } = session_language.resolve_session_lang()
	const reason = applied_reason(run_label, answers, false)
	const comment_reason = applied_reason(run_label, answers, session_language.is_japanese(lang))
	const recorded = await record(issue, { is_applied: true, reason }, read.body, comment_reason)

	if (recorded !== SUCCESS_EXIT_CODE) return FAILURE_EXIT_CODE

	const problem = await issue_run_verdict.apply_labels(issue, [run_label, AUTO_OK_LABEL])

	return problem === undefined ? SUCCESS_EXIT_CODE : refused(issue, `${problem}; ${RETRY_HINT}`)
}

async function apply(
	issue: string,
	run_label: string,
	answers: RunLabelFlags = {},
): Promise<number> {
	const read = await read_issue(issue)

	if (read === undefined) return refused(issue, UNREADABLE)
	if (issue_publication_state.is_pending(read.body)) return refused(issue, 'publication is pending')

	const settled = settled_of(read)

	if (settled === undefined) return await apply_to(issue, run_label, read, answers)

	console.info(`${session_cite.issue(issue)}: nothing to apply — ${settled}`)

	return SUCCESS_EXIT_CODE
}

async function decline(issue: string, reason: string): Promise<number> {
	const read = await read_issue(issue)

	if (read === undefined) return refused(issue, UNREADABLE)

	return await record(issue, { is_applied: false, reason }, read.body, reason)
}

const auto_ok_judge_write = { apply, decline }

export { auto_ok_judge_write }
