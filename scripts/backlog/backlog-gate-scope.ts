import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { OptedInRead, TrackingRead } from '#scripts/auto-ok/auto-ok-cli'
import type { BusyRead } from '#scripts/epic/epic-busy'
import { epic_graph } from '#scripts/epic/epic-graph'
import { epic_index } from '#scripts/epic/epic-index'
import type { OpenIssueData } from '#scripts/git/git-schemas'
import { issue_number_shape } from '#scripts/issue/issue-number-shape'
import { issue_run_hold } from '#scripts/issue/issue-run-hold'
import { issue_state_cli } from '#scripts/issue/issue-state-cli'
import type { ImplementRate } from '#scripts/lane/lane-implement-rate'
import { lane_plan } from '#scripts/lane/lane-plan'
import { lane_registry } from '#scripts/lane/lane-registry'
import type { SizeRatios } from '#scripts/lane/lane-size-stats'
import { lane_state } from '#scripts/lane/lane-state'
import { backlog_overlap } from './backlog-overlap'
import { backlog_plan_comment } from './backlog-plan-comment'
import { backlog_pool } from './backlog-pool'
import type { GateScope } from './backlog-rank'

type OptedIn = Extract<OptedInRead, { kind: 'read' }>
type Tracking = Extract<TrackingRead, { kind: 'read' }>

const IDLE: BusyRead = { kind: 'idle' }

// Everything the answer is assembled from, read once and passed down rather than re-fetched.
// `implement_rate` is the rate `issue:file` projects a declared size by (joshuafolkken/kit#6066).
interface PoolContext {
	opted_in: OptedIn
	tracking: Tracking
	repo: string
	exclude: ReadonlyArray<number>
	implement_rate: ImplementRate | undefined
	growth?: SizeRatios | undefined
	// The interrupt defects outside the pool that hold the backlog (`backlog-interrupt.ts`).
	interrupts?: ReadonlyArray<OpenIssueData>
}

// The rows the offer's cap bounds — the standalone half.
function standalone_keys(context: PoolContext): ReadonlySet<string> {
	return backlog_pool.standalone_keys(context.opted_in.issues, {
		tracked: epic_index.withheld_children(context.tracking, context.opted_in.issues),
		exclude: context.exclude,
		repo: context.repo,
	})
}

// The issues whose lane yielded on a plan it kept (`lane-yield.ts`) — offered first (`backlog-rank.ts`,
// joshuafolkken/kit#5107).
function yielded_keys(context: PoolContext, directory: string): ReadonlySet<string> {
	const yielded = context.opted_in.issues.filter((issue) =>
		lane_plan.is_yielded(issue.number, directory),
	)

	return new Set(yielded.map(({ number }) => epic_graph.key_of({ number, repo: context.repo })))
}

const WORK_TREE_MARKER = '.git'

// The issues whose lane work tree is still on disk, read off the lane root. `lane_registry.list_lanes`
// is not used: it spawns `git worktree list` and the seat-ownership probes on every selection, which
// the offline measurement refuses (`tools/backlog/backlog-measure-guard.ts`).
async function open_lane_issues(): Promise<Array<string>> {
	const root = await lane_registry.lane_root_directory()
	if (!existsSync(root)) return []

	return readdirSync(root).filter(
		(name) =>
			issue_number_shape.is_issue_number(name) &&
			existsSync(path.join(root, name, WORK_TREE_MARKER)),
	)
}

// An open lane's issue labels: the listing's when it carries the issue, else the issue's own read.
async function lane_labels(
	issue: string,
	issues: ReadonlyArray<OpenIssueData>,
): Promise<ReadonlyArray<string>> {
	const listed = issues.find((candidate) => String(candidate.number) === issue)
	if (listed !== undefined) return (listed.labels ?? []).map((label) => label.name)
	const read = await issue_state_cli.read_issue(issue)

	return read.kind === 'state' && read.state.state === 'OPEN' ? read.state.labels : []
}

// The running lanes still carry the pickup label, so the opted-in listing holds their bodies too —
// which is what lets a candidate be held back from a path a running lane already declares.
// `backlog:plan --waves` reads the same scope, so its first wave is this offer. Their lane state
// records name a paused holder in the wait it causes (joshuafolkken/kit#4270); they are local files.
// A lane's recorded plan (joshuafolkken/kit#4864), else a plan comment (joshuafolkken/kit#4923), is
// read in place of the body (joshuafolkken/kit#4937). A running lane in `read` the listing misses
// declares its recorded plan (joshuafolkken/kit#7185).
// A parked issue whose lane is still open holds its declared paths until it resumes or is withdrawn
// (joshuafolkken/kit#9307): a park leaves `in-progress` on, and the lane keeps the unfinished
// work whenever it is not vacant (`run-merge-steps.ts` `close_vacant_lane`). It starts from the open lanes,
// so a lane the opted-in listing misses (a named run without `auto-ok`) holds too: its labels are read
// on their own, and an unreadable or closed one holds nothing.
// A lane kept after its plan yielded holds the same way until it is relaunched (joshuafolkken/kit#9766):
// `run:merge` keeps it where it has unpushed commits (`run-merge-withdrawn.ts` `collect_yield`).
async function is_holding(issue: string, issues: ReadonlyArray<OpenIssueData>): Promise<boolean> {
	if (lane_plan.is_yielded(Number(issue), process.cwd())) return true

	return issue_run_hold.is_parked_in_flight(await lane_labels(issue, issues))
}

async function parked_holders(issues: ReadonlyArray<OpenIssueData>): Promise<Array<number>> {
	const lanes = await open_lane_issues()
	const parked = await Promise.all(
		lanes.map(async (issue) => ((await is_holding(issue, issues)) ? [Number(issue)] : [])),
	)

	return parked.flat()
}

async function gate_scope(context: PoolContext, read: BusyRead = IDLE): Promise<GateScope> {
	const { issues } = context.opted_in
	const directory = process.cwd()
	const declared = await backlog_plan_comment.declared_of(issues, directory)
	const parked = await parked_holders(issues)
	const holders = [...backlog_overlap.running_numbers(read), ...parked]

	return {
		standalone: standalone_keys(context),
		declared: lane_plan.with_holder_plans(declared, holders, directory),
		lanes: await lane_state.read_states(issues.map((issue) => String(issue.number))),
		yielded: yielded_keys(context, directory),
		parked,
	}
}

const backlog_gate_scope = { gate_scope, parked_holders }

export { backlog_gate_scope }
export type { OptedIn, PoolContext }
