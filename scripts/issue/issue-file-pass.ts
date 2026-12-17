import { git_gh_issue_list, MAX_SCANNED } from '#scripts/gh/git-gh-issue-list'
import type { ImplementRate } from '#scripts/lane/lane-implement-rate'
import { lane_net_read } from '#scripts/lane/lane-net-read'
import type { SizeRatios } from '#scripts/lane/lane-size-stats'
import { status_icons } from '#scripts/lib/status-icons'
import { defect_origin_cli } from './defect-origin-cli'
import { issue_auto_ok, type AutoOkFiling } from './issue-auto-ok'
import { issue_cap_files } from './issue-cap-files'
import { issue_file, type FileArguments } from './issue-file'
import { issue_file_lane_hint } from './issue-file-lane-hint'
import { issue_file_worker } from './issue-file-worker'
import { issue_lint_cli } from './issue-lint-cli'
import { issue_priority } from './issue-priority'
import { issue_sample_required } from './issue-sample-required'
import { issue_sample_source } from './issue-sample-source'
import { issue_scout_cli, type ScoutOutcome } from './issue-scout-cli'
import { issue_wip, type WipCap } from './issue-wip'
import { measure_twin } from './measure-twin'
import { premise_judge } from './premise-judge'
import { rework_classification } from './rework-classification'
import { rework_reference_state } from './rework-reference-state'
import { size_estimate } from './size-estimate'

// The one pass of `josh issue:file`: every check the body and the arguments are answered by — the
// local ones, the start condition read as a pull request, the WIP count and the duplicate scout — run
// on every call and each printing its own refusals, so one call prints every problem and one reissue
// fixes them all (joshuafolkken/kit#5833).

// `GH_REPO` is the variable `gh` reads `{owner}/{repo}` from, so setting it points every listing the
// scout and `epic:bundle` make at the target repository rather than at this checkout.
const GH_REPO_VARIABLE = 'GH_REPO'

function restore_repository(original: string | undefined): void {
	if (original === undefined) Reflect.deleteProperty(process.env, GH_REPO_VARIABLE)
	else process.env[GH_REPO_VARIABLE] = original
}

// Keep the target available through placement, then restore the caller's exact environment.
async function with_repository_restored<Result>(action: () => Promise<Result>): Promise<Result> {
	const original = process.env[GH_REPO_VARIABLE]

	try {
		return await action()
	} finally {
		restore_repository(original)
	}
}

interface Filing {
	args: FileArguments
	body: string
	target: string
	current: string
	scouted?: ScoutOutcome | undefined
	// `issue:file` run directly: an unpublished split child is placed here. A caller filing through
	// `file_issue` (`issue:spill`, `--batch`) places its children itself (joshuafolkken/kit#8172).
	is_placing_split?: boolean
}

function auto_ok_filing(filing: Filing): AutoOkFiling {
	return {
		is_opted_out: filing.args.is_auto_ok_opted_out,
		is_cross_repository: !issue_file.is_same_repository(filing.target, filing.current),
		labels: issue_file.labels_of(filing.args, filing.body),
		body: filing.body,
	}
}

// Every refusal the body and the arguments carry, read locally — `[]` when the body is admitted.
function refusals_of(
	filing: Filing,
	rate: ImplementRate | undefined,
	growth: SizeRatios,
): ReadonlyArray<string> {
	const problems = [
		...issue_lint_cli.filing_problems(filing.body),
		...issue_lint_cli.problems(filing.body, issue_file.labels_of(filing.args, filing.body)),
		size_estimate.guide_problem(filing.body, filing.args.route, { rate, growth }),
		issue_sample_required.problem(filing.body),
		issue_auto_ok.declaration_problem(filing.body),
		issue_auto_ok.opt_out_problem(auto_ok_filing(filing)),
		issue_priority.problem(filing.body, filing.args.labels),
		issue_file.origin_problem(filing.body, filing.target, filing.current),
	]

	return problems
		.filter((problem) => problem !== undefined)
		.map((problem) => `${status_icons.HOLD_ICON} ${problem}`)
}

// `open` names the candidates still unanswered; the `--distinct` to paste carries the ones the call
// already declared too, so the reissue drops none of them.
function unacknowledged_message(
	open: ReadonlyArray<number>,
	declared: ReadonlyArray<number>,
): string {
	const listed = open.map(String).join(',')
	const pasted = [...new Set([...declared, ...open])].map(String).join(',')

	return `${status_icons.HOLD_ICON} duplicate candidate(s) ${listed} not declared separate — read each (\`issue-fold-existing.md\`); fold into a duplicate, or reissue with \`--distinct ${pasted}\` when each is a separate deliverable.`
}

// The target's open Issues, pull requests excluded by the listing itself; `undefined` when unreadable.
async function open_count(target: string): Promise<number | undefined> {
	const outcome = await git_gh_issue_list.issue_list({
		json_fields: 'number',
		limit: MAX_SCANNED,
		repo: target,
	})

	return outcome.json === undefined ? undefined : issue_wip.count_of(outcome.json)
}

// The count is printed whatever it answers, and the filing is held only past the cap with no
// exemption declared. An unreadable count warns and goes on: the cap makes growth visible, and a
// listing outage is not a reason to stop the run a blocked filing exists for.
async function is_count_clear(filing: Filing, cap: WipCap): Promise<boolean> {
	const count = await open_count(filing.target)

	if (count === undefined) {
		console.error(issue_wip.UNREAD_MESSAGE)

		return true
	}

	const verdict = issue_wip.verdict_of(count, filing.args, cap)

	console.info(issue_wip.count_line(count, filing.target, verdict, cap))
	if (verdict === issue_wip.HELD) console.error(issue_wip.HELD_MESSAGE)

	return verdict !== issue_wip.HELD
}

// A `JOSH_WIP_CAP` that is neither a positive integer nor `off` refuses the filing by name.
async function is_wip_clear(filing: Filing): Promise<boolean> {
	const setting = issue_wip.read_cap()

	if (setting.kind === 'problem') {
		console.error(`${status_icons.HOLD_ICON} ${setting.problem}`)

		return false
	}

	return await is_count_clear(filing, setting.cap)
}

// Set before the scout and left set for `epic:bundle`, so both read the target's backlog.
function point_listings_at(filing: Filing): void {
	if (issue_file.is_same_repository(filing.target, filing.current)) return

	process.env[GH_REPO_VARIABLE] = filing.target
}

async function scout_filing(filing: Filing): Promise<ScoutOutcome | undefined> {
	point_listings_at(filing)

	return await issue_scout_cli.scout({ title: filing.args.title, body: filing.body }, filing.target)
}

// A measurement an open issue already declares is held whatever `--distinct` says: the same command
// against the same bound is one measurement, never a separate deliverable (joshuafolkken/kit#6008).
function is_measure_clear(outcome: ScoutOutcome): boolean {
	const problem = measure_twin.problem(outcome.measure_twins ?? [])

	if (problem === undefined) return true
	console.error(`${status_icons.HOLD_ICON} ${problem}`)

	return false
}

function is_candidate_clear(filing: Filing, outcome: ScoutOutcome): boolean {
	const answered = issue_file.acknowledged(filing.args, filing.target, filing.current)
	const open = issue_file.unacknowledged(outcome.candidates, answered)

	if (open.length > 0) console.error(unacknowledged_message(open, filing.args.distinct))

	return open.length === 0
}

// The scout's report is printed whatever it finds — by `issue:file --batch` for a filing it scouted —
// and the filing is held until every title match it names is declared separate and no open issue
// declares its measurement.
async function is_scout_clear(filing: Filing): Promise<boolean> {
	const outcome = filing.scouted ?? (await scout_filing(filing))

	if (outcome === undefined) return false
	if (filing.scouted === undefined) console.info(outcome.report)
	point_listings_at(filing)
	const verdicts = [is_candidate_clear(filing, outcome), is_measure_clear(outcome)]

	return verdicts.every(Boolean)
}

// Every label the create call carries, or `undefined` when an `auto-ok` filing names neither run label.
// The decision reads the labels the body's declarations add, so a declared breaking change is excluded
// like its label.
function labels_of(filing: Filing): ReadonlyArray<string> | undefined {
	const auto_ok = issue_auto_ok.decide(auto_ok_filing(filing))

	console.info(issue_auto_ok.line_of(auto_ok))
	const labels = issue_file.labels_of(filing.args, filing.body, auto_ok.is_applied)
	const problem = filing.args.handoff_problem ?? issue_file.triage_problem(labels)

	if (problem === undefined) return labels
	console.error(`${status_icons.HOLD_ICON} ${problem}`)

	return undefined
}

// The files the body names near their code-line cap, weighed in this checkout — so only for a filing
// into this repository (joshuafolkken/kit#7184).
async function cap_refusals(filing: Filing): Promise<ReadonlyArray<string>> {
	if (!issue_file.is_same_repository(filing.target, filing.current)) return []
	const problem = issue_cap_files.problem(
		await issue_cap_files.near_cap(filing.body, process.cwd()),
	)

	return problem === undefined ? [] : [`${status_icons.HOLD_ICON} ${problem}`]
}

// The body's unreadable premises, run in this checkout — so, like `cap_refusals`, only for a filing
// into this repository.
function premise_refusals(filing: Filing): ReadonlyArray<string> {
	if (!issue_file.is_same_repository(filing.target, filing.current)) return []

	return premise_judge
		.draft_problems(filing.body)
		.map((problem) => `${status_icons.HOLD_ICON} ${problem}`)
}

// A bug body with no traced origin gets the merges `defect:origin` would propose, searched in this
// checkout — so only for a filing into this repository (joshuafolkken/kit#8774).
async function origin_candidates(filing: Filing): Promise<ReadonlyArray<string>> {
	if (!issue_file.is_same_repository(filing.target, filing.current)) return []
	const listing = await defect_origin_cli.filing_listing(filing.body)

	return listing === undefined ? [] : [listing]
}

// A non-defect body citing delivered work with no new goal is rework filed as an enhancement
// (joshuafolkken/kit#8799). The cited states are read in one query; an unreadable state warns and
// lets the filing through, so a GitHub outage never blocks filing.
async function rework_refusals(filing: Filing): Promise<ReadonlyArray<string>> {
	const cited = rework_classification.cited(filing.body)
	if (cited.length === 0) return []
	const delivered = await rework_reference_state.delivered(cited, filing.target)

	if (delivered === undefined) {
		console.warn('⚠ the rework check could not read the cited states; filed without it')

		return []
	}

	const problem = rework_classification.problem(filing.body, delivered)

	return problem === undefined ? [] : [`${status_icons.HOLD_ICON} ${problem}`]
}

function admitted_with(candidates: ReadonlyArray<string>): boolean {
	for (const listing of candidates) console.info(listing)

	return true
}

// The size estimate is judged at the ledger's recent implement rate (joshuafolkken/kit#6025).
async function is_admitted(filing: Filing): Promise<boolean> {
	const { implement_rate, growth } = await lane_net_read.measurements()
	const refusals = [
		...refusals_of(filing, implement_rate, growth),
		...(await cap_refusals(filing)),
		...premise_refusals(filing),
		...(await rework_refusals(filing)),
	]
	const candidates = await origin_candidates(filing)

	issue_lint_cli.warn(filing.body)
	if (refusals.length === 0) return admitted_with(candidates)
	const hint = await issue_file_lane_hint.lines_of(filing.args.found_during, filing.body)

	console.error([...refusals, ...candidates, ...hint].join('\n'))

	return false
}

// The start condition's citation read against GitHub.
async function is_source_clear(filing: Filing): Promise<boolean> {
	const is_here = issue_file.is_same_repository(filing.target, filing.current)
	const problem = await issue_sample_source.problem(filing.body, {
		repo: is_here ? undefined : filing.target,
	})

	if (problem === undefined) return true
	console.error(`${status_icons.HOLD_ICON} ${problem}`)

	return false
}

// Every step runs whatever the others answer, cheapest first, so one call prints every refusal: the
// body's own refusals and the run label, then the start condition's citation, the WIP count and the
// duplicate scout's search (`--batch` scouts every filing up front). The labels, or `undefined` when
// any refused.
async function labels_in_one_pass(filing: Filing): Promise<ReadonlyArray<string> | undefined> {
	const is_body_clear = await is_admitted(filing)
	const labels = labels_of(filing)
	const verdicts = [
		is_body_clear,
		labels !== undefined,
		issue_file_worker.is_worker_clear(filing, labels ?? filing.args.labels),
		await is_source_clear(filing),
		await is_wip_clear(filing),
		await is_scout_clear(filing),
	]

	return verdicts.every(Boolean) ? labels : undefined
}

const issue_file_pass = {
	GH_REPO_VARIABLE,
	labels_in_one_pass,
	scout_filing,
	with_repository_restored,
}

export { issue_file_pass }
export type { Filing }
