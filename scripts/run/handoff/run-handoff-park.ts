import { issue_cite } from '#scripts/issue/issue-cite'
import {
	NEEDS_DECISION_LABEL,
	NEEDS_HUMAN_MERGE_LABEL,
	RUN_STALLED_LABEL,
} from '#scripts/issue/issue-labels'
import { issue_state_cli } from '#scripts/issue/issue-state-cli'
import { run_step_evidence } from '#scripts/run/step/run-step-evidence'
import type { WorkflowHandoff } from './run-handoff-args'
import { run_handoff_tree } from './run-handoff-tree'

// A parked Issue is refused before the child starts (joshuafolkken/kit#9267): the review broker refuses
// one, so a child started on it would implement and pass the gate before it first heard. The mark is
// never lifted here — lifting it is the owner's decision.

type ParkedLabel = (issue: string) => Promise<string | undefined>

// The label that stops a launch. `needs-human-merge` asks for the merge alone, and an unreadable Issue
// reads as not parked, as the broker's own read does (`lane-parked.ts`).
async function parked_label(issue: string): Promise<string | undefined> {
	const read = await issue_state_cli.read_issue(issue)
	if (read.kind !== 'state') return undefined

	return run_step_evidence.park_of(
		read.state.labels.filter((label) => label !== NEEDS_HUMAN_MERGE_LABEL),
	)
}

// `run:park --clear` lifts `needs-decision` and `run:stalled` (joshuafolkken/kit#9807).
function way_out(issue: string, label: string): string {
	if (label === NEEDS_DECISION_LABEL) {
		return `record the decision with \`pnpm josh issue:comment ${issue} --body-file <path> --from-user\`, run \`pnpm josh run:park ${issue} --clear\`, then hand it off again`
	}

	if (label === RUN_STALLED_LABEL) {
		return `fix the cause the park comment names, run \`pnpm josh run:park ${issue} --clear\`, then hand it off again`
	}

	return `\`run:park --clear\` does not lift \`${label}\`; settle what it records and have its owner remove the label, then hand it off again`
}

async function refusal(
	handoff: WorkflowHandoff,
	read_label: ParkedLabel,
): Promise<string | undefined> {
	const issue = run_handoff_tree.issue_of(handoff.line)
	if (issue === undefined || !run_handoff_tree.is_lane_keyword(handoff.keyword)) return undefined

	const label = await read_label(issue)
	if (label === undefined) return undefined

	return `${issue_cite.plain_for('terminal', issue)} is parked (\`${label}\`), so nothing was started — ${way_out(issue, label)}`
}

const run_handoff_park = { parked_label, refusal }

export type { ParkedLabel }
export { run_handoff_park }
