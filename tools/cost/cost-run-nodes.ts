import { cost_transcript, type SessionFile } from '#scripts/cost-runtime/cost-transcript'
import type { UsageRecord } from '#scripts/cost-runtime/cost-usage'
import { git_branch } from '#scripts/git/git-branch'

// Classifying a run's transcripts into role-tagged tree nodes.
//
// **No transcript line records a session's role** — `JOSH_LANE_CHILD` and its siblings are live
// environment variables that never reach disk — so the role is read from where the file sat and the
// order it ran in: a delegated unit is a subagent, an own file under a lane's project slug is a lane
// child, and an own file under the main checkout's slug is the parent that launched the run, a wake
// of it (told by its opening prompt) or another conversation the user ran beside it. Depth and the immediate parent come from the qualified id `cost-transcript.ts`
// already builds; a nested subagent therefore reads its own depth rather than the parent's alone.

type RunRole = 'parent' | 'wake' | 'conversation' | 'lane' | 'subagent'

const PARENT_DEPTH = 0
const LANE_DEPTH = 1
const FIRST = 0

// What a node needs about a session that the file alone does not carry: its priced records, the
// preamble its first request opened with, and whether the transcript could be read at all. Injected
// rather than read here so the classification is a pure function a test drives with fabricated files.
interface SessionFacts {
	records: ReadonlyArray<UsageRecord>
	baseline_tokens: number
	is_readable: boolean
}

// The two things only the caller knows: how to fetch a session's facts by id, and whether a given
// file is a lane child's (and if so, for which issue). Both are fed from the filesystem by `load`,
// and from literals by a unit test.
interface NodeContext {
	facts: (session_id: string) => SessionFacts
	lane_issue: (file: SessionFile) => number | undefined
	// What a lane child's own transcript records about its phase. Asked of lane children only, since the
	// cut binds nowhere else and reading every transcript a second time would double the load.
	lane_marks: (file: SessionFile) => LaneMarks
	// Whether a main-checkout session was started by the supervisor's wake, read off its opening prompt.
	// Asked of the mains after the first only; a conversation the user opened there is not a wake.
	is_wake: (file: SessionFile) => boolean
}

interface RunNode {
	session_id: string
	role: RunRole
	// The issue the session worked on, read from its branch or lane slug; `undefined` for an
	// orchestrator whose branch names none.
	issue: number | undefined
	// The session this one was launched under: the root parent for a lane child or a wake, the
	// spawning session for a subagent (at any depth), `undefined` for the root parent itself.
	parent_id: string | undefined
	// Distance from the root parent: `0` for the parent and the other main-checkout sessions, `1` for a lane child or a
	// subagent of the parent, `2` for a subagent of a lane child or a nested subagent, and so on.
	depth: number
	modified_ms: number
	records: ReadonlyArray<UsageRecord>
	baseline_tokens: number
	is_readable: boolean
	// Whether the implementation-phase cut ended this session; always `false`
	// outside a lane child.
	took_cut: boolean
	// Whether this lane child was relaunched into the ship phase — its `run:cut --resume` answered
	// `resume`, the pre-gate cut's verdict; always `false` outside a lane child.
	is_ship: boolean
}

type LaneMarks = Pick<RunNode, 'took_cut' | 'is_ship'>

function branch_issue(records: ReadonlyArray<UsageRecord>): number | undefined {
	for (const record of records) {
		const issue = git_branch.issue_from_branch(record.branch)

		if (issue !== undefined) return issue
	}

	return undefined
}

// A session's own start, so the earliest main-checkout session can be told from the wakes that
// resumed it. One with no readable timestamp sorts last, the honest place for one whose order is
// unknown.
function started_ms(records: ReadonlyArray<UsageRecord>): number {
	const stamps = records.map((record) => record.at_ms).filter((ms) => ms !== undefined)

	return stamps.length === FIRST ? Infinity : Math.min(...stamps)
}

interface Split {
	mains: Array<SessionFile>
	lanes: Array<SessionFile>
	subs: Array<SessionFile>
}

function bucket_of(file: SessionFile, context: NodeContext): keyof Split {
	if (file.is_delegated) return 'subs'
	if (context.lane_issue(file) === undefined) return 'mains'

	return 'lanes'
}

function split_files(files: ReadonlyArray<SessionFile>, context: NodeContext): Split {
	const split: Split = { mains: [], lanes: [], subs: [] }

	for (const file of files) split[bucket_of(file, context)].push(file)

	return split
}

// The main-checkout own sessions oldest-first, so the head is the parent and the tail are its wakes
// or the conversations the user ran beside it.
function order_mains(mains: ReadonlyArray<SessionFile>, context: NodeContext): Array<SessionFile> {
	return [...mains].toSorted(
		(left, right) =>
			started_ms(context.facts(left.session_id).records) -
			started_ms(context.facts(right.session_id).records),
	)
}

function to_node(
	file: SessionFile,
	role: RunRole,
	head: Pick<RunNode, 'issue' | 'parent_id' | 'depth'>,
	facts: SessionFacts,
): RunNode {
	return {
		session_id: file.session_id,
		role,
		modified_ms: file.modified_ms,
		records: facts.records,
		baseline_tokens: facts.baseline_tokens,
		is_readable: facts.is_readable,
		took_cut: false,
		is_ship: false,
		...head,
	}
}

function main_role(file: SessionFile, is_parent: boolean, context: NodeContext): RunRole {
	if (is_parent) return 'parent'

	return context.is_wake(file) ? 'wake' : 'conversation'
}

function main_node(
	file: SessionFile,
	is_parent: boolean,
	root_id: string,
	context: NodeContext,
): RunNode {
	return to_node(
		file,
		main_role(file, is_parent, context),
		{ issue: undefined, parent_id: is_parent ? undefined : root_id, depth: PARENT_DEPTH },
		context.facts(file.session_id),
	)
}

function lane_node(file: SessionFile, root_id: string | undefined, context: NodeContext): RunNode {
	const facts = context.facts(file.session_id)
	const node = to_node(
		file,
		'lane',
		{
			issue: context.lane_issue(file) ?? branch_issue(facts.records),
			parent_id: root_id,
			depth: LANE_DEPTH,
		},
		facts,
	)

	return { ...node, ...context.lane_marks(file) }
}

// A subagent's depth counts from the root parent, so a unit under a lane child sits one below the
// lane's own depth. The immediate parent is the qualified id's owner before its last separator, which
// is the spawning session at any nesting.
function sub_node(
	file: SessionFile,
	lane_roots: ReadonlySet<string>,
	context: NodeContext,
): RunNode {
	const facts = context.facts(file.session_id)
	const base = lane_roots.has(cost_transcript.owning_session_id(file)) ? LANE_DEPTH : PARENT_DEPTH

	return to_node(
		file,
		'subagent',
		{
			issue: branch_issue(facts.records),
			parent_id: cost_transcript.parent_session_id(file),
			depth: base + file.depth,
		},
		facts,
	)
}

// One run's files classified. The mains are ordered so the earliest is the parent and the rest are
// wakes or conversations; lanes and subagents hang off it.
function build_nodes(files: ReadonlyArray<SessionFile>, context: NodeContext): Array<RunNode> {
	const split = split_files(files, context)
	const mains = order_mains(split.mains, context)
	const root_id = mains[FIRST]?.session_id
	const lane_roots = new Set(split.lanes.map((file) => file.session_id))

	return [
		...mains.map((file, index) =>
			main_node(file, index === FIRST, root_id ?? file.session_id, context),
		),
		...split.lanes.map((file) => lane_node(file, root_id, context)),
		...split.subs.map((file) => sub_node(file, lane_roots, context)),
	]
}

const cost_run_nodes = {
	issue_from_branch: git_branch.issue_from_branch,
	started_ms,
	split_files,
	order_mains,
	build_nodes,
}

export type { LaneMarks, NodeContext, RunNode, RunRole, SessionFacts }
export { cost_run_nodes }
