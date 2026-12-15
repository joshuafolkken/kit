import { cost_transcript, type SessionFile } from '#scripts/cost-runtime/cost-transcript'
import { figure_format } from '#scripts/lib/figure-format'
import { time_spans } from '#scripts/time-runtime/time-spans'
import { cost_audit_read } from '#tools/cost-audit/cost-audit-read'
import type { RunNode } from '#tools/cost/cost-run-nodes'
import type { RunTree } from '#tools/cost/cost-run-tree'

// A tree's wall clock by role and by what it waited on: model, tool execution, human.
//
// The run-tree report sums each role's active minutes; this splits them by the span partition
// `time-spans.ts` reads — a span is named by the event that closes it, so one session's three
// figures add up to its elapsed time. A delegated unit is labelled by the agent type its
// `meta.json` names (`cost-audit-read.ts`), so a producer reads apart from a reviewer.
//
// **Roles are not added together.** A unit's wall clock overlaps the wait of the session that
// delegated it, so the rows are each role's own clock, not shares of one total.

const SUBAGENT_ROLE = 'subagent'
const ROLE_PAD = 30
const { format_minutes } = figure_format

interface RoleWaits {
	role: string
	session_count: number
	model_ms: number
	tool_ms: number
	human_ms: number
}

type WaitFigures = Omit<RoleWaits, 'role' | 'session_count'>

const NO_WAITS: WaitFigures = { model_ms: 0, tool_ms: 0, human_ms: 0 }

const CATEGORY_FIELD: Readonly<Record<string, keyof WaitFigures>> = {
	[time_spans.MODEL_CATEGORY]: 'model_ms',
	[time_spans.TOOL_CATEGORY]: 'tool_ms',
	[time_spans.HUMAN_CATEGORY]: 'human_ms',
}

function role_of(node: RunNode, file: SessionFile): string {
	if (node.role !== SUBAGENT_ROLE) return node.role

	const agent_type = cost_audit_read.agent_type_of(file.path)

	return agent_type === undefined ? node.role : `${SUBAGENT_ROLE}:${agent_type}`
}

function session_waits(file: SessionFile): WaitFigures {
	const totals = { ...NO_WAITS }
	const { spans } = time_spans.parse_timeline(cost_transcript.read_raw(file))

	for (const span of spans) {
		const field = CATEGORY_FIELD[span.category]

		if (field !== undefined) totals[field] += span.duration_ms
	}

	return totals
}

function add(row: RoleWaits, waits: WaitFigures): RoleWaits {
	return {
		role: row.role,
		session_count: row.session_count + 1,
		model_ms: row.model_ms + waits.model_ms,
		tool_ms: row.tool_ms + waits.tool_ms,
		human_ms: row.human_ms + waits.human_ms,
	}
}

function tally(rows: Map<string, RoleWaits>, role: string, waits: WaitFigures): void {
	rows.set(role, add(rows.get(role) ?? { role, session_count: 0, ...NO_WAITS }, waits))
}

function elapsed_of(row: RoleWaits): number {
	return row.model_ms + row.tool_ms + row.human_ms
}

// One row per role, longest clock first. A node whose file is missing from the tree is skipped.
function build(tree: Pick<RunTree, 'files' | 'nodes'>): Array<RoleWaits> {
	const files = new Map(tree.files.map((file) => [file.session_id, file]))
	const rows = new Map<string, RoleWaits>()

	for (const node of tree.nodes) {
		const file = files.get(node.session_id)

		if (file !== undefined) tally(rows, role_of(node, file), session_waits(file))
	}

	return [...rows.values()].toSorted((left, right) => elapsed_of(right) - elapsed_of(left))
}

function row_line(row: RoleWaits): string {
	const waits = `model ${format_minutes(row.model_ms)} · tool ${format_minutes(row.tool_ms)} · human ${format_minutes(row.human_ms)}`

	return `  ${row.role.padEnd(ROLE_PAD)} ${format_minutes(elapsed_of(row))}  ${String(row.session_count)} session(s) · ${waits}`
}

function format_lines(rows: ReadonlyArray<RoleWaits>): Array<string> {
	return ['', 'By role and wait (each role its own clock):', ...rows.map((row) => row_line(row))]
}

const time_role_waits = { build, format_lines }

export type { RoleWaits }
export { time_role_waits }
