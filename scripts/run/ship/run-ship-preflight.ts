import { readFile } from 'node:fs/promises'
import { git_gh_command } from '#scripts/gh/git-gh-command'
import { git_pr } from '#scripts/gh/git-pr'
import { changed_paths } from '#scripts/git/changed-paths'
import { git_branch } from '#scripts/git/git-branch'
import { git_issue } from '#scripts/git/git-issue'
import { git_preflight, type Unmet } from '#scripts/git/git-preflight'
import { cli_body } from '#scripts/josh/cli-body'
import type { JoshResult } from '#scripts/josh/josh-run'
import { lane_ledger_write } from '#scripts/lane/lane-ledger-write'
import { error_text } from '#scripts/lib/error-message'
import { report_format_reference } from '#scripts/report/report-format-reference'
import { acceptance_map } from '#scripts/review/acceptance-map'
import { acceptance_map_check } from '#scripts/review/acceptance-map-check'
import { live_evidence } from '#scripts/review/live-evidence'
import { removed_tests_check } from '#scripts/review/removed-tests-check'
import { run_ship_behind_default } from './run-ship-behind-default'
import { run_ship_body_draft } from './run-ship-body-draft'
import { run_ship_lap } from './run-ship-lap'
import { run_ship_lock } from './run-ship-lock'
import { run_ship_planned } from './run-ship-planned'
import { run_ship_preflight_reuse, type PreflightKey } from './run-ship-preflight-reuse'
import { run_ship_prepared_children } from './run-ship-prepared-children'
import { run_ship_scoped } from './run-ship-scoped'

// `josh ship`'s first stage. The commit stage (`git -y`'s preflight) and the merge (`followup`'s
// live-evidence refusal) run after the review and the gate, so a stop there would repeat them.
// **Every precondition decidable before the review is asked here, and all of them are reported at
// once.** No check is new: the classification, issue and branch answers
// are `git_preflight.problems_of`, and the evidence answer is `live_evidence.verdict_for` over the same
// changed paths and the body this ship will deliver — `--body-file` when given, else the ship body
// draft, else the open PR's. The `unplanned` answer is the branch's code files the lane's `lane:plan`
// record never listed (`run-ship-planned.ts`).
//
// The scoped pair runs last, met rather than stopped on (`run-ship-scoped.ts`), so the review and the
// gate start on a tree both checks are green on.
//
// A stop names the kinds of the preconditions it found unmet, beside the git preflight's own, so the
// lane ledger can count which one stops ships (joshuafolkken/kit#4166).

const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1
const UNREADABLE = Symbol('unreadable body')
const PRECONDITION = {
	LIVE_EVIDENCE: 'live-evidence',
	ACCEPTANCE_MAP: 'acceptance-map',
	REMOVED_TESTS: 'removed-tests',
	LOCK: 'lock',
	SCOPED: 'scoped',
	UNPLANNED: run_ship_planned.PRECONDITION,
	PREPARED_CHILDREN: run_ship_prepared_children.PRECONDITION,
	UNREADABLE: 'unreadable',
} as const
// The kinds `asked_problems` asks; `unreadable` is a failed read, not a precondition asked.
const ASKED_KINDS = [
	...Object.values(git_preflight.PRECONDITION),
	PRECONDITION.LIVE_EVIDENCE,
	PRECONDITION.ACCEPTANCE_MAP,
	PRECONDITION.REMOVED_TESTS,
	PRECONDITION.LOCK,
	PRECONDITION.UNPLANNED,
	PRECONDITION.PREPARED_CHILDREN,
]
const DEFERRED: PreflightResult = {
	code: SUCCESS_EXIT_CODE,
	out: 'ready — scoped pair left to the tree the sync stage merges: the default branch moved',
}
const EVIDENCE_PROBLEM = `This change touches runtime code, but the body this ship delivers has no ${live_evidence.EVIDENCE_HEADING} section: run the acceptance criteria for real and write it into the ship body draft run:prep wrote (josh ship reads it when --body-file is omitted), or pass the body with --body-file <path>. Write it ${live_evidence.EVIDENCE_FORMAT}`
const EVIDENCE_PENDING = `This change touches runtime code and no PR is open yet: write the ${live_evidence.EVIDENCE_HEADING} section into the ship body draft run:prep wrote (or a file handed to josh ship with --body-file <path>), or the ship refuses. Write it ${live_evidence.EVIDENCE_FORMAT}`

// The draft `josh ship` reads when `--body-file` is omitted, named so the run fills that file in.
function acceptance_pending_text(draft_path: string): string {
	return `Fill in this ${acceptance_map.MAP_HEADING} section in the ship body draft ${draft_path} — josh ship reads it when --body-file is omitted — replacing each pending row's ending with what met or deferred it (format: ${report_format_reference.pointer(report_format_reference.ACCEPTANCE_MAP_HEADING)}), and write ${live_evidence.EVIDENCE_HEADING} there before the ship, or the ship refuses:`
}

interface PreflightRequest {
	title: string
	body_path: string | undefined
}

// `preconditions` names the kinds a stopped stage found unmet, each once, in the order they were asked.
interface PreflightResult extends JoshResult {
	preconditions?: ReadonlyArray<string>
}

// `unmet` stops `run:chain`; `notices` are printed beside its pass.
interface ChainReport {
	unmet: Array<Unmet>
	notices: Array<string>
}

// The body the next ship delivers: `--body-file`, else the run's ship body draft, else the open PR's.
async function body_text(body_path: string | undefined): Promise<string | undefined> {
	if (body_path !== undefined) return cli_body.read_file_or_stdin(body_path)
	const branch = await git_branch.current()
	const issue = git_issue.branch_number(branch)
	const draft = issue === undefined ? undefined : await run_ship_body_draft.existing(issue)

	if (draft !== undefined) return await readFile(draft, 'utf8')

	return await git_gh_command.pr_get_body(branch)
}

function of_kind(kind: string, problems: ReadonlyArray<string>): Array<Unmet> {
	return problems.map((problem) => ({ kind, problem }))
}

// `no_body_problem` answers a runtime change with no body to read at all — no `--body-file` and no open
// PR, which is every run before its ship opens one.
async function evidence_problems(
	body_path: string | undefined,
	no_body_problem: string = EVIDENCE_PROBLEM,
): Promise<Array<Unmet>> {
	const [paths, body] = await Promise.all([
		changed_paths.read_changed_paths(false),
		body_text(body_path),
	])

	if (live_evidence.verdict_for(paths, body) !== 'required') return []

	return of_kind(PRECONDITION.LIVE_EVIDENCE, [
		body === undefined ? no_body_problem : EVIDENCE_PROBLEM,
	])
}

function refusal(problems: ReadonlyArray<Unmet>): PreflightResult {
	const lines = problems.map(({ problem }) => `  - ${problem}`)
	const head = `${String(problems.length)} pull-request precondition(s) unmet before the review and the gate:`
	const preconditions = [...new Set(problems.map(({ kind }) => kind))]

	return { code: FAILURE_EXIT_CODE, out: [head, ...lines].join('\n'), preconditions }
}

// The reads here run in the ship's own process, where the commit stage's ran in a `git -y` child: a
// throw — a `--body-file` path that does not exist, a git read that failed — would escape `ship()`
// past the stop a supervised ship hands back on, so it is reported as one more unmet precondition.
// Each side is caught on its own, so one side's failed read never hides what the other side found.
async function caught(problems: Promise<Array<Unmet>>): Promise<Array<Unmet>> {
	try {
		return await problems
	} catch (error) {
		return of_kind(PRECONDITION.UNREADABLE, [error_text.message_of(error)])
	}
}

async function readable_body(
	body_path: string | undefined,
): Promise<string | undefined | typeof UNREADABLE> {
	try {
		return await body_text(body_path)
	} catch {
		return UNREADABLE
	}
}

// `followup`'s acceptance-map refusal, asked of the body this ship will deliver. A branch with no issue
// number is `git_preflight`'s problem to name, and an unreadable body the evidence side's.
async function acceptance_problems(body_path: string | undefined): Promise<Array<Unmet>> {
	const issue = git_issue.branch_number(await git_branch.current())
	const body = await readable_body(body_path)

	if (issue === undefined || body === UNREADABLE) return []
	const problem = await acceptance_map_check.body_refusal(issue, body)

	return problem === undefined ? [] : of_kind(PRECONDITION.ACCEPTANCE_MAP, [problem])
}

// `followup`'s removed-test refusal, asked of the body this ship will deliver.
async function removed_test_problems(body_path: string | undefined): Promise<Array<Unmet>> {
	const body = await readable_body(body_path)

	if (body === UNREADABLE) return []
	const problem = await removed_tests_check.body_refusal(body)

	return problem === undefined ? [] : of_kind(PRECONDITION.REMOVED_TESTS, [problem])
}

async function lock_problems(): Promise<Array<Unmet>> {
	return of_kind(PRECONDITION.LOCK, await run_ship_lock.lock_problems())
}

async function planned_problems(): Promise<Array<Unmet>> {
	return of_kind(PRECONDITION.UNPLANNED, await run_ship_planned.problems())
}

async function prepared_children_problems(): Promise<Array<Unmet>> {
	return of_kind(PRECONDITION.PREPARED_CHILDREN, await run_ship_prepared_children.problems())
}

type TreeParts = [Array<Unmet>, Array<Unmet>, Array<Unmet>, Array<Unmet>]

// The judgments read off the Issue, the body and the tree alone — the git preflight with its
// classification, the evidence, the removed tests and the lane plan — so `josh preflight:check` asks
// them before the review through these same calls (joshuafolkken/kit#7773).
async function tree_parts(
	cli_input: string | undefined,
	body_path: string | undefined,
	no_body_problem?: string,
): Promise<TreeParts> {
	return await Promise.all([
		caught(git_preflight.problems_of({ cli_input, will_open_pr: true })),
		caught(evidence_problems(body_path, no_body_problem)),
		caught(removed_test_problems(body_path)),
		caught(planned_problems()),
	])
}

// The lock file is asked here too, so a drift stops the ship before the gate
// rather than being rewritten by the pre-push hook's install under the push.
async function asked_problems(request: PreflightRequest): Promise<Array<Unmet>> {
	const [[preflight, evidence, removed, planned], acceptance, lock] = await Promise.all([
		tree_parts(request.title, request.body_path),
		caught(acceptance_problems(request.body_path)),
		caught(lock_problems()),
	])

	return [...preflight, ...evidence, ...acceptance, ...removed, ...lock, ...planned]
}

// The tree judgments `run:chain` asks before the review, of the body the ship will read when
// `--body-file` is omitted. Missing live evidence is a notice, not unmet: it is written after the
// review, so the ship and `followup` refuse it; before a PR exists it is asked for as that draft, as
// `ahead` does.
async function chain_problems(): Promise<ChainReport> {
	const [preflight, evidence, removed, planned] = await tree_parts(
		undefined,
		undefined,
		EVIDENCE_PENDING,
	)

	return {
		unmet: [...preflight, ...removed, ...planned],
		notices: evidence.map(({ problem }) => problem),
	}
}

// Every evaluation, passed or stopped, writes the kinds it asked beside the ones it found unmet, so
// the ledger reads each kind's stops against its evaluations (joshuafolkken/kit#7874). A kind found
// unmet was evaluated, so a failed read's `unreadable` joins the kinds asked rather than stopping unasked.
async function recorded(
	result: PreflightResult,
	evaluated: ReadonlyArray<string>,
): Promise<PreflightResult> {
	const issue = git_issue.branch_number(await git_branch.current())
	const unmet = [...(result.preconditions ?? [])]

	if (issue !== undefined) {
		await lane_ledger_write.record_preflight({
			issue: Number(issue),
			evaluated: [...new Set([...evaluated, ...unmet])],
			unmet,
		})
	}

	return result
}

async function scoped_stage(): Promise<PreflightResult> {
	const scoped = await run_ship_scoped.scoped_pair()

	if (scoped.code === SUCCESS_EXIT_CODE) return { code: SUCCESS_EXIT_CODE, out: 'ready' }

	return { ...scoped, preconditions: [PRECONDITION.SCOPED] }
}

// **A default branch that moved leaves the pair to the merged tree** (joshuafolkken/kit#8304): the sync
// stage merges it and, with a pull request open, runs the pair over the merged tree before its push;
// without one the gate stage's pair is the first. Either stops a red pair before any push, and this
// one's record would not outlive the merge's moved base.
async function asked_stage(request: PreflightRequest): Promise<PreflightResult> {
	const problems = await run_ship_lap.timed(
		run_ship_lap.STEP.PRECONDITIONS,
		async () => await asked_problems(request),
	)

	if (problems.length > 0) return await recorded(refusal(problems), ASKED_KINDS)
	if (await run_ship_behind_default.is_merge_ahead()) return await recorded(DEFERRED, ASKED_KINDS)

	return await recorded(await scoped_stage(), [...ASKED_KINDS, PRECONDITION.SCOPED])
}

// The title and the body this ship delivers key the reuse; an unreadable body is asked every time.
async function reuse_key(request: PreflightRequest): Promise<PreflightKey | undefined> {
	const [branch, body] = await Promise.all([git_branch.current(), readable_body(request.body_path)])
	const issue = git_issue.branch_number(branch)

	if (issue === undefined || body === UNREADABLE) return undefined

	return { issue, inputs: `${request.title}\n${body ?? ''}` }
}

// The prepared children are asked ahead of the reuse: a child filed after a pass leaves the tree
// unmoved, so a reused pass would ship past it unpublished (joshuafolkken/kit#8542). Only the ship
// asks them, never `run:chain`: a planned one is published, which a check must not do.
async function stage(request: PreflightRequest): Promise<PreflightResult> {
	const prepared = await caught(prepared_children_problems())

	if (prepared.length > 0) {
		return await recorded(refusal(prepared), [PRECONDITION.PREPARED_CHILDREN])
	}

	const key = await reuse_key(request)

	return await run_ship_preflight_reuse.run(key, async () => await asked_stage(request))
}

async function classification_problems(issue_number: string): Promise<Array<Unmet>> {
	await git_pr.release_classification(issue_number, await git_branch.current())

	return []
}

// Only a body still to be written is handed every row as pending: a draft or an open PR's body keeps
// the refusal, which names just the rows missing, stale or deferred to an issue that does not exist.
async function pending_map(
	issue_number: string,
	body: string | undefined,
): Promise<string | undefined> {
	if (body !== undefined) return undefined

	return acceptance_map.skeleton(await git_gh_command.issue_get_body(issue_number))
}

// The rows land in the ship body draft as well as in the report (joshuafolkken/kit#4168).
async function pending_text(issue_number: string, map: string): Promise<string> {
	const draft = await run_ship_body_draft.prepare(issue_number, map)

	return `${acceptance_pending_text(draft)}\n${map}`
}

// A refusal of a draft already written names it again, so a later `run:step` still points at the file.
async function draft_refusal_text(issue_number: string, problem: string): Promise<string> {
	const draft = await run_ship_body_draft.existing(issue_number)

	return draft === undefined ? problem : `${acceptance_pending_text(draft)}\n${problem}`
}

// The acceptance-map refusal asked early carries the rows to write, identifiers included, built by
// `acceptance_map.skeleton` — the one builder `josh pr` uses too (joshuafolkken/kit#4244). An Issue
// with no criteria to build rows from keeps the refusal's own wording.
async function acceptance_pending(issue_number: string): Promise<Array<Unmet>> {
	const body = await body_text(undefined)
	const problem = await acceptance_map_check.body_refusal(issue_number, body)

	if (problem === undefined) return []
	const map = await pending_map(issue_number, body)
	const pending =
		map === undefined
			? await draft_refusal_text(issue_number, problem)
			: await pending_text(issue_number, map)

	return of_kind(PRECONDITION.ACCEPTANCE_MAP, [pending])
}

// **The same refusals, asked before the ship rather than by it**: a missing classification, missing
// evidence or an unmapped acceptance criterion is known long before the ship, yet refused there at the
// run's largest context. `run:prep` (and so `run:entry`)
// and `run:step` print this, so the Issue body and the PR body are met while they are cheap. Nothing
// here replaces `stage`: the ship and `followup` still refuse on all of them. Before the PR exists the
// evidence can only live in the file the ship will be handed, so it is asked for as that file, not
// reported as a body that already failed.
async function ahead(issue_number: string): Promise<Array<string>> {
	const [classification, evidence, acceptance] = await Promise.all([
		caught(classification_problems(issue_number)),
		caught(evidence_problems(undefined, EVIDENCE_PENDING)),
		caught(acceptance_pending(issue_number)),
	])

	return [...classification, ...evidence, ...acceptance].map(({ problem }) => problem)
}

const run_ship_preflight = {
	SCOPED_PRECONDITION: PRECONDITION.SCOPED,
	EVIDENCE_PENDING,
	EVIDENCE_PROBLEM,
	acceptance_pending_text,
	ahead,
	body_text,
	chain_problems,
	stage,
}

export type { ChainReport, PreflightRequest, PreflightResult }
export { run_ship_preflight }
