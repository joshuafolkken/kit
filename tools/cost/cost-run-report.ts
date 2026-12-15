import { cost_transcript } from '#scripts/cost-runtime/cost-transcript'
import { session_cite } from '#scripts/issue/session-cite'
import { figure_format } from '#scripts/lib/figure-format'
import { cost_run_issues, type IssueTotals } from './cost-run-issues'
import type { RunNode } from './cost-run-nodes'
import { cost_run_phase, type PhaseTotals } from './cost-run-phase'
import { cost_run_roles, type RoleTotals, type SessionRow } from './cost-run-roles'
import { cost_run_split, type RunSplit } from './cost-run-split'
import { cost_run_tree } from './cost-run-tree'

// The `--run` scope's report: a run tree summed by role, in dollars.
//
// It is the axis the hand measurement of 2026-09-13 read and no command could print — what share of
// a whole batch the parent, its lane children, their subagents and the wakes each cost. Merges are
// not derivable from transcripts alone, so that count is reported `not measured` rather than as a
// zero, the same rule the unattributed transcript count follows.

const FAILURE_EXIT_CODE = 1
const OK_EXIT_CODE = 0
const JSON_INDENT = 2
const NOT_MEASURED = 'not measured'
const ROLE_PAD = 8
const ISSUE_PAD = 6
const { format_minutes, format_share, format_tokens, format_usd } = figure_format

interface RunCostReport {
	scope: string
	session_count: number
	// Runs in the store, or `undefined` for a session tree, which is not chosen from the clustered runs.
	run_count: number | undefined
	// Merges the run produced, or `undefined` when it could not be read — transcripts carry no record
	// of a merge, so this is `not measured` unless a caller supplies it.
	merged: number | undefined
	unattributed_count: number
	unreadable_count: number
	total_usd: number
	total_elapsed_ms: number
	roles: ReadonlyArray<RoleTotals>
	sessions: ReadonlyArray<SessionRow>
	// The sessions summed per Issue, with whether the implementation cut ended any of them — the
	// comparison a batch is judged by. Carried in `--json` only.
	issues: ReadonlyArray<IssueTotals>
	// The lane children's requests and dollars by the phase each session worked in.
	worker_phases: ReadonlyArray<PhaseTotals>
	// The tree split at `--split-at`, by role on each side, or `undefined` when no instant was named.
	split: RunSplit | undefined
}

// What a caller layers over the tree report: the lines it leads with, and the instant to split it at.
interface ReportView {
	lead: ReadonlyArray<string>
	split_at_ms: number | undefined
}

const DEFAULT_VIEW: ReportView = { lead: [], split_at_ms: undefined }

function build(
	run_count: number | undefined,
	unattributed_count: number,
	nodes: ReadonlyArray<RunNode>,
	split_at_ms?: number,
): RunCostReport {
	const roles = cost_run_roles.build(nodes)

	return {
		scope: 'run tree',
		session_count: nodes.length,
		run_count,
		merged: undefined,
		unattributed_count,
		unreadable_count: roles.unreadable_count,
		total_usd: roles.total_usd,
		total_elapsed_ms: roles.total_elapsed_ms,
		roles: roles.roles,
		sessions: roles.sessions,
		issues: cost_run_issues.build(roles.sessions),
		worker_phases: cost_run_phase.build(nodes),
		split: split_at_ms === undefined ? undefined : cost_run_split.build(nodes, split_at_ms),
	}
}

function count_or_missing(count: number | undefined): string {
	return count === undefined ? NOT_MEASURED : String(count)
}

function header_lines(report: RunCostReport): Array<string> {
	return [
		`run tree — ${String(report.session_count)} session(s), ${format_minutes(report.total_elapsed_ms)} active, ${format_usd(report.total_usd)}`,
		`runs in store: ${count_or_missing(report.run_count)} · merges: ${count_or_missing(report.merged)} · transcripts outside this run: ${String(report.unattributed_count)} · unreadable: ${String(report.unreadable_count)}`,
	]
}

function role_line(role: RoleTotals, report: RunCostReport): string {
	const spent = `${format_usd(role.cost_usd)} ${format_share(role.cost_usd, report.total_usd)}`
	const time = `${format_minutes(role.elapsed_ms)} ${format_share(role.elapsed_ms, report.total_elapsed_ms)}`
	const counts = `${String(role.session_count)} session(s) · ${String(role.request_count)} req · preamble ${format_tokens(role.preamble_tokens)}`

	return `  ${role.role.padEnd(ROLE_PAD)} ${spent}  ${time}  ${counts}`
}

function role_lines(report: RunCostReport): Array<string> {
	return [
		'',
		'By role (cost-heaviest first):',
		...report.roles.map((role) => role_line(role, report)),
	]
}

function session_issue(issue: number | undefined): string {
	return issue === undefined ? '—' : session_cite.issue(issue)
}

function session_parent(parent_id: string | undefined): string {
	return parent_id === undefined ? '' : ` ← ${parent_id}`
}

function session_line(row: SessionRow): string {
	const tag = `${row.role.padEnd(ROLE_PAD)} d${String(row.depth)} ${session_issue(row.issue).padEnd(ISSUE_PAD)}`
	const identity = `  ${tag} ${row.session_id}`

	if (!row.is_measured) return `${identity}  ${NOT_MEASURED}${session_parent(row.parent_id)}`

	const usage = `${String(row.request_count)} req · output ${format_tokens(row.output_tokens)}`
	const spent = `${format_usd(row.cost_usd)} · ${format_minutes(row.elapsed_ms)} · ${usage} · preamble ${format_tokens(row.preamble_tokens)}`

	return `${identity}  ${spent}${session_parent(row.parent_id)}`
}

function session_lines(report: RunCostReport): Array<string> {
	return ['', 'Sessions (cost-heaviest first):', ...report.sessions.map((row) => session_line(row))]
}

// **`lead` is prepended, not built here.** The run-state block the no-argument `josh time` leads with
// is a caller's concern — `josh cost --run` passes none — so this report stays a cost report and only
// the lines it is handed sit above it.
function format_report(report: RunCostReport, lead: ReadonlyArray<string> = []): string {
	const split = report.split === undefined ? [] : cost_run_split.format_lines(report.split)
	const phases = cost_run_phase.format_lines(report.worker_phases)
	const body = [
		...header_lines(report),
		...role_lines(report),
		...phases,
		...split,
		...session_lines(report),
	]

	return (lead.length === 0 ? body : [...lead, '', ...body]).join('\n')
}

function print_report(report: RunCostReport, is_json: boolean, lead: ReadonlyArray<string>): void {
	console.info(
		is_json ? JSON.stringify(report, undefined, JSON_INDENT) : format_report(report, lead),
	)
}

// The empty message is `cost_transcript`'s, so the `--run` scope names the same directories the
// session and issue scopes do when nothing was found.
function report_empty(cwd: string): number {
	const searched = cost_transcript.searched_directories(cost_transcript.transcript_directories(cwd))

	for (const line of cost_transcript.missing_message(searched, undefined)) console.error(line)

	return FAILURE_EXIT_CODE
}

// The `--run` scope end to end: load the tree the command ran in, roll it up by role, print it. An
// absent transcript store is reported in words, never priced at zero.
function run(
	cwd: string,
	run_id: string | undefined,
	is_json: boolean,
	view: ReportView = DEFAULT_VIEW,
): number {
	const tree = cost_run_tree.load(cwd, run_id)

	if (tree === undefined) return report_empty(cwd)

	const report = build(tree.run_count, tree.unattributed_count, tree.nodes, view.split_at_ms)

	print_report(report, is_json, view.lead)

	return OK_EXIT_CODE
}

const cost_run_report = { NOT_MEASURED, build, format_report, report_empty, run }

export type { ReportView, RunCostReport }
export { cost_run_report }
