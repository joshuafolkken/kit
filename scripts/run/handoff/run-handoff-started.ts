import { issue_cite } from '#scripts/issue/issue-cite'
import { lane_child_record } from '#scripts/lane/lane-child-record'
import { lane_registry } from '#scripts/lane/lane-registry'
import type { WorkflowHandoff } from './run-handoff-args'
import { run_handoff_brief, type HandedEntry, type LedgerPorts } from './run-handoff-brief'
import { run_handoff_tree } from './run-handoff-tree'

// What a hand-off records once its child has started: the brief's ledger row, and — for a detached
// child in its issue's lane — the process itself, which `lane:pause` and the reaper find it by
// (`lane-child-record.ts`). The child is already running, so a record that fails is said, not thrown.

interface StartedEntry extends HandedEntry {
	handoff: WorkflowHandoff
	directory: string
}

interface StartedPorts extends Pick<LedgerPorts, 'append_ledger'> {
	now: () => number
	write: (line: string) => void
	// Launches the detached collector of the child's merge (`run-handoff-collect.ts`).
	collect: (issue: string) => void
}

/** The brief goes on the ledger once its child starts, so a start that failed can be handed off again. */
function recorded(started: StartedEntry, ports: StartedPorts): void {
	run_handoff_brief.record(started, ports.now(), ports.append_ledger)
}

// A child kept in the checkout already on its branch has no lane, and `lane:resume` refuses without
// one — recorded, it could be paused and never continued.
async function is_in_lane(issue: string, directory: string): Promise<boolean> {
	try {
		const lane = await lane_registry.lane_location(issue)

		return lane.directory === directory
	} catch {
		return false
	}
}

/** `recorded`, with a detached child in its issue's lane recorded under that issue. */
async function recorded_child(
	started: StartedEntry,
	pid: number,
	ports: StartedPorts,
): Promise<void> {
	recorded(started, ports)

	const { directory, handoff } = started
	const issue = run_handoff_tree.issue_of(handoff.line)

	if (issue === undefined) return

	const is_lane = await is_in_lane(issue, directory)

	if (is_lane && lane_child_record.record(issue, pid, handoff.keyword)) {
		ports.collect(issue)

		return
	}

	const cited = issue_cite.plain_for('terminal', issue)

	ports.write(`run:handoff: pid not recorded — \`lane:pause\` cannot find the child of ${cited}`)
}

const run_handoff_started = { recorded, recorded_child }

export { run_handoff_started }
