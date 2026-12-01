import { beforeEach, describe, expect, it, vi } from 'vitest'

const read_issue_mock = vi.hoisted(() => vi.fn())
const is_pending_mock = vi.hoisted(() => vi.fn())
const prrun_token_mock = vi.hoisted(() => vi.fn())
const open_pr_mock = vi.hoisted(() => vi.fn())
const read_plan_mock = vi.hoisted(() => vi.fn())
const pr_return_mock = vi.hoisted(() => vi.fn())
const evidence_mock = vi.hoisted(() => vi.fn())

vi.mock('./run-step-evidence', () => ({ run_step_evidence: { read: evidence_mock } }))
vi.mock('#scripts/issue/issue-state-cli', () => ({
	issue_state_cli: { read_issue: read_issue_mock },
}))
vi.mock('./run-halfrun-resume', () => ({ run_halfrun_resume: { is_pending: is_pending_mock } }))
vi.mock('./run-prrun-resume', () => ({ run_prrun_resume: { resume_token: prrun_token_mock } }))
vi.mock('./run-open-pr', () => ({ run_open_pr: { is_pending: open_pr_mock } }))
vi.mock(import('./run-pr-return'), async (import_original) => {
	const actual = await import_original()

	return { run_pr_return: { ...actual.run_pr_return, read: pr_return_mock } }
})
vi.mock('#scripts/backlog/backlog-plan-comment', () => ({
	backlog_plan_comment: { read_plan: read_plan_mock },
}))

const { run_stage_read } = await import('./run-stage-read')
const { run_stage } = await import('./run-stage')
const { PLAN_UNVERIFIED_LABEL, PLANNED_LABEL } = await import('#scripts/issue/issue-labels')

const ISSUE = '3042'

function open_with(labels: ReadonlyArray<string>): unknown {
	return { kind: 'state', state: { state: 'OPEN', labels, is_human_review: false } }
}

beforeEach(() => {
	read_issue_mock.mockReset()
	is_pending_mock.mockReset().mockResolvedValue(false)
	prrun_token_mock.mockReset().mockResolvedValue(undefined)
	open_pr_mock.mockReset().mockResolvedValue(false)
	read_plan_mock.mockReset().mockResolvedValue(undefined)
	pr_return_mock.mockReset().mockResolvedValue({ red_checks: [], comments: [] })
	evidence_mock.mockReset().mockResolvedValue(undefined)
})

// joshuafolkken/kit#9267: the stage line agrees with the verdict the same evidence gives.
describe('run_stage_read.read_stage — the worktree’s evidence', () => {
	it('starts a planned issue whose tree was checked at the gate', async () => {
		read_issue_mock.mockResolvedValue(open_with([PLANNED_LABEL]))
		evidence_mock.mockResolvedValue('gate')

		const read = await run_stage_read.read_stage(ISSUE)

		expect(evidence_mock).toHaveBeenCalledWith(ISSUE)
		expect(run_stage.decide(read.state, 'fullrun', read.evidence).start).toBe('gate')
	})

	it('leaves kickoff and a command already reached where the state puts them', () => {
		expect(run_stage.decide(run_stage.FRESH, 'kickoff', 'gate').start).toBe('plan')
		expect(run_stage.decide(run_stage.PLANNED, 'kickoff', 'gate').is_reached).toBe(true)
		expect(run_stage.decide(run_stage.PLANNED, 'kickoff', 'gate').start).not.toBe('gate')
	})

	it('reads no evidence past a recorded stop', async () => {
		read_issue_mock.mockResolvedValue(open_with([]))
		is_pending_mock.mockResolvedValue(true)

		await run_stage_read.read_stage(ISSUE)

		expect(evidence_mock).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#5700: a fullrun lane's `issue:plan` posts the plan comment without `run:planned`, so
// the lane dispatched again after a yield reads the comment as its recorded plan.
describe('run_stage_read.read_stage — a plan recorded before a yield', () => {
	it('reads a plan comment without the label as planned, so the run starts at implement', async () => {
		read_issue_mock.mockResolvedValue(open_with(['run:lane']))
		read_plan_mock.mockResolvedValue('## 計画')

		const read = await run_stage_read.read_stage(ISSUE)

		expect(read_plan_mock).toHaveBeenCalledWith(Number(ISSUE))
		expect(read.state).toBe(run_stage.PLANNED)
		expect(run_stage.decide(read.state, 'fullrun').start).toBe('implement')
	})

	it('starts from the plan as before when neither the label nor a plan comment is recorded', async () => {
		read_issue_mock.mockResolvedValue(open_with(['run:lane']))

		const read = await run_stage_read.read_stage(ISSUE)

		expect(read.state).toBe(run_stage.FRESH)
		expect(run_stage.decide(read.state, 'fullrun').start).toBe('plan')
	})
})

describe('run_stage_read.read_stage — an existing fullrun pull request', () => {
	it('resumes an open pull request at the gate without claiming a marked stop', async () => {
		read_issue_mock.mockResolvedValue(open_with([]))
		open_pr_mock.mockResolvedValue(true)

		const read = await run_stage_read.read_stage(ISSUE)

		expect(read.state).toBe(run_stage.PR_OPEN)
		expect(run_stage.decide(read.state, 'fullrun').start).toBe('gate')
		expect(read.prrun_token).toBeUndefined()
		expect(read.returned).toBeUndefined()
	})

	// joshuafolkken/kit#7313: a red pull request dispatched back resumed at the gate and shipped unfixed.
	it('resumes an open pull request with a red required check at implementation, naming it', async () => {
		read_issue_mock.mockResolvedValue(open_with([]))
		open_pr_mock.mockResolvedValue(true)
		pr_return_mock.mockResolvedValue({ red_checks: ['CI / test'], comments: [] })

		const read = await run_stage_read.read_stage(ISSUE)

		expect(read.state).toBe(run_stage.PR_RETURNED)
		expect(run_stage.decide(read.state, 'fullrun').start).toBe('implement')
		expect(read.returned).toContain('red required check: CI / test')
	})

	it('keeps an explicit halfrun stop without reading another pull request', async () => {
		read_issue_mock.mockResolvedValue(open_with([]))
		is_pending_mock.mockResolvedValue(true)

		const read = await run_stage_read.read_stage(ISSUE)

		expect(read.state).toBe(run_stage.HALFRUN_STOPPED)
		expect(open_pr_mock).not.toHaveBeenCalled()
	})
})

describe('run_stage_read.read_stage — a returned-for-fix read that fails', () => {
	const FAILURE = 'gh unavailable'

	it('resumes at the gate with a warning rather than stopping the entry', async () => {
		const warn_spy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

		read_issue_mock.mockResolvedValue(open_with([]))
		open_pr_mock.mockResolvedValue(true)
		pr_return_mock.mockRejectedValue(new Error(FAILURE))

		const read = await run_stage_read.read_stage(ISSUE)

		expect(read.state).toBe(run_stage.PR_OPEN)
		expect(read.returned).toBeUndefined()
		expect(warn_spy).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(FAILURE))
	})
})

describe('run_stage_read.read_stage — the planned mark (joshuafolkken/kit#3042)', () => {
	it('reads the kickoff label as planned', async () => {
		read_issue_mock.mockResolvedValue(open_with([PLANNED_LABEL]))

		const read = await run_stage_read.read_stage(ISSUE)

		expect(read.state).toBe(run_stage.PLANNED)
	})

	it('reads the kickoff label as planned whatever its letter case on GitHub', async () => {
		read_issue_mock.mockResolvedValue(open_with([PLANNED_LABEL.toUpperCase()]))

		const read = await run_stage_read.read_stage(ISSUE)

		expect(read.state).toBe(run_stage.PLANNED)
	})

	// joshuafolkken/kit#7733: a plan from another repository's checkout is planned again here.
	it('reads plan:unverified as fresh despite run:planned and a plan comment', async () => {
		read_issue_mock.mockResolvedValue(open_with([PLANNED_LABEL, PLAN_UNVERIFIED_LABEL]))
		read_plan_mock.mockResolvedValue('## 計画')

		const read = await run_stage_read.read_stage(ISSUE)

		expect(read.state).toBe(run_stage.FRESH)
		expect(run_stage.decide(read.state, 'fullrun').start).toBe('plan')
	})

	it('reads a bare planned roadmap label as fresh, not as a posted plan', async () => {
		read_issue_mock.mockResolvedValue(open_with(['planned']))

		expect(PLANNED_LABEL).not.toBe('planned')
		const read = await run_stage_read.read_stage(ISSUE)

		expect(read.state).toBe(run_stage.FRESH)
	})
})
