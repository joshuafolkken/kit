import { issue_cite } from '#scripts/issue/issue-cite'
import { lane_child_record } from '#scripts/lane/lane-child-record'
import type { WorkflowHandoff } from './run-handoff-args'
import { run_handoff_brief, type HandedEntry, type LedgerPorts } from './run-handoff-brief'
import { run_handoff_tree } from './run-handoff-tree'

// What a hand-off records once its child has started: the brief's ledger row, and — for a detached
// child on an issue — the process itself, which `lane:pause` and the reaper find it by
// (`lane-child-record.ts`). The child is already running, so a record that fails is said, not thrown.

interface StartedEntry extends HandedEntry {
	handoff: WorkflowHandoff
}

interface StartedPorts extends Pick<LedgerPorts, 'append_ledger'> {
	now: () => number
	write: (line: string) => void
}

/** The brief goes on the ledger once its child starts, so a start that failed can be handed off again. */
function recorded(started: StartedEntry, ports: StartedPorts): void {
	run_handoff_brief.record(started, ports.now(), ports.append_ledger)
}

/** `recorded`, with the detached child's process recorded under the issue it runs. */
function recorded_child(started: StartedEntry, pid: number, ports: StartedPorts): void {
	recorded(started, ports)

	const issue = run_handoff_tree.issue_of(started.handoff.line)

	if (issue === undefined || lane_child_record.record(issue, pid)) return

	const cited = issue_cite.plain_for('terminal', issue)

	ports.write(`run:handoff: pid not recorded — \`lane:pause\` cannot find the child of ${cited}`)
}

const run_handoff_started = { recorded, recorded_child }

export { run_handoff_started }
