import type { IssueState } from '#scripts/issue/issue-state'
import type { PrepParts } from '#scripts/run/prep/run-prep'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_step, type StepEvidence } from './run-step'

// Kept apart from `run-step-cli.test.ts`, which is near the file-length cap.

const to_parts_mock = vi.hoisted(() => vi.fn())

vi.mock('#scripts/run/prep/run-prep-cli', () => ({
	run_prep_cli: {
		parse_number: () => '4156',
		gather: async () => ({}),
		to_parts: to_parts_mock,
	},
}))
vi.mock('#scripts/run/carry/run-carry', () => ({
	run_carry: {
		repository_directory: async () => '/repo',
		read_carry: () => ({ kind: 'none' }),
		carry_path: (directory: string) => `${directory}/carry`,
		retrospective_done_of: () => false,
		is_at_cut_cap: () => false,
	},
}))
vi.mock('#scripts/lane/lane-child-marker', () => ({
	lane_child_marker: { is_child_of: () => false, marked_issue: () => undefined },
}))

const { run_step_cli } = await import('./run-step-cli')

const SUCCESS = 0
const ISSUE = '4156'
const OPEN_STATE: IssueState = { state: 'OPEN', labels: [], is_human_review: false }
const info_mock = vi.fn()

function parts(evidence: StepEvidence | undefined, state: IssueState): PrepParts {
	return {
		issue_number: ISSUE,
		content_body: 'body',
		state,
		state_failure: '',
		latest_scope: 'skip',
		latest_reason: 'window is 12h',
		has_changes: false,
		locations: '',
		ship_problems: [],
		evidence,
	}
}

async function token(
	evidence: StepEvidence | undefined,
	overrides: Partial<IssueState> = {},
): Promise<string> {
	to_parts_mock.mockReturnValue(parts(evidence, { ...OPEN_STATE, ...overrides }))
	expect(await run_step_cli.run([ISSUE])).toBe(SUCCESS)

	return String(info_mock.mock.calls[0]?.[0] ?? '')
}

beforeEach(() => {
	info_mock.mockReset()
	vi.spyOn(console, 'info').mockImplementation(info_mock)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
	vi.stubEnv('JOSH_RUN_HEADLESS', '')
})

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
})

// joshuafolkken/kit#9267: a run without a cut goes on from where the checked tree stands.
describe('run_step_cli.run — the worktree’s evidence', () => {
	it.each([run_step.GATE, run_step.WAIT])('answers %s where the tree shows it', async (shown) => {
		expect(await token(shown)).toBe(shown)
	})

	it('answers implement without evidence', async () => {
		expect(await token(undefined)).toBe(run_step.IMPLEMENT)
	})

	it('lets a closed issue win over the evidence', async () => {
		expect(await token(run_step.GATE, { state: 'CLOSED' })).not.toBe(run_step.GATE)
	})

	it('lets a human review win over the evidence', async () => {
		expect(await token(run_step.GATE, { is_human_review: true })).not.toBe(run_step.GATE)
	})
})
