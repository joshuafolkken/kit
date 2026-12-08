import { issue_read_cli } from '#scripts/issue/issue-read-cli'
import { issue_state_cli } from '#scripts/issue/issue-state-cli'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { run_next } from '#scripts/run/next/run-next'
import { run_investigation_record } from '#scripts/run/ship/run-investigation-record'
import { run_ship_preflight } from '#scripts/run/ship/run-ship-preflight'
import { run_step, type StepEvidence } from '#scripts/run/step/run-step'
import { run_step_evidence } from '#scripts/run/step/run-step-evidence'
import { latest_scope_cli } from '#scripts/version/latest-scope-cli'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { run_prep_cli } from './run-prep-cli'
import { run_prep_locate } from './run-prep-locate'

const ISSUE = '9267'

beforeEach(() => {
	vi.spyOn(issue_read_cli, 'read_block').mockResolvedValue({ kind: 'missing' })
	vi.spyOn(run_prep_locate, 'locate').mockResolvedValue('')
	vi.spyOn(run_ship_preflight, 'ahead').mockResolvedValue([])
	vi.spyOn(run_investigation_record, 'load').mockResolvedValue(undefined)
	vi.spyOn(lane_child_marker, 'is_child_of').mockReturnValue(false)
	vi.spyOn(latest_scope_cli, 'scope_decision').mockReturnValue({ scope: 'skip', reason: 'recent' })
})

afterEach(() => {
	vi.restoreAllMocks()
})

async function verdict(
	evidence: StepEvidence | undefined,
	state = 'OPEN',
	is_human_review = false,
): Promise<string> {
	vi.spyOn(run_step_evidence, 'read').mockResolvedValue(evidence)
	vi.spyOn(issue_state_cli, 'read_issue').mockResolvedValue({
		kind: 'state',
		state: { state, labels: [], is_human_review },
	})
	const parts = run_prep_cli.to_parts(ISSUE, await run_prep_cli.gather(ISSUE))

	expect(run_step_evidence.read).toHaveBeenCalledWith(ISSUE)

	return run_step.pre_verdict(run_next.to_input(parts))
}

// joshuafolkken/kit#9267: `run:next` and `run:entry` both judge on these parts.
it.each(['gate', 'wait'] as const)('carries the %s evidence into the verdict', async (evidence) => {
	expect(await verdict(evidence)).toBe(evidence)
})

it('answers implement without evidence', async () => {
	expect(await verdict(undefined)).toBe(run_step.IMPLEMENT)
})

it('lets a closed issue and a human review win over the evidence', async () => {
	expect(await verdict('gate', 'CLOSED')).toBe(run_step.ALREADY_DONE)
	expect(await verdict('gate', 'OPEN', true)).toBe(run_step.HUMAN_REVIEW)
})
