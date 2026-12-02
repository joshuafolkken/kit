import { NEEDS_DECISION_LABEL } from '#scripts/issue/issue-labels'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResumeReads } from './run-resume-reads'
import { run_step } from './run-step'
import { run_step_evidence, type ResumeState, type StateInput } from './run-step-evidence'

// joshuafolkken/kit#9290: where two resume records disagree, one rule says which answers.

const OPEN_INPUT: StateInput = { is_settled: false, labels: [] }

function fake_reads(): ResumeReads {
	return {
		is_other_ship_running: vi.fn(() => false),
		is_own_branch: vi.fn(async () => true),
		is_gated: vi.fn(async () => true),
		is_reviewed: vi.fn(async () => false),
		has_unanswered: vi.fn(async () => false),
		is_pr_open: vi.fn(async () => false),
		returned: vi.fn(async (): Promise<string | undefined> => undefined),
		is_owner_gone: vi.fn(async () => false),
		final_round: vi.fn(() => undefined),
	}
}

const reads = fake_reads()
const RED = 'red required check: CI / test'
const FAILURE = 'gh unavailable'

async function resolve(input = OPEN_INPUT): Promise<ResumeState> {
	return await run_step_evidence.resolve(reads, input)
}

beforeEach(() => {
	Object.assign(reads, fake_reads())
})

describe('run_step_evidence.resolve — a running ship', () => {
	it('answers wait from the ship’s own result', async () => {
		vi.mocked(reads.is_other_ship_running).mockReturnValue(true)

		const state = await run_step_evidence.resolve(reads, OPEN_INPUT)

		expect(state).toMatchObject({ evidence: run_step.WAIT, wait: 'ship' })
		expect(reads.is_own_branch).not.toHaveBeenCalled()
	})
})

describe('run_step_evidence.resolve — the final-round mark', () => {
	it.each([
		['owed', 'owed'],
		['spent', 'spent'],
		[undefined, 'open'],
	] as const)('reads a %s mark as %s', async (mark, review) => {
		vi.mocked(reads.final_round).mockReturnValue(mark)

		expect(await resolve()).toMatchObject({ review })
	})
})

describe('run_step_evidence.resolve — a park label', () => {
	it('answers the wait as park over a running ship, leaving the final round as marked', async () => {
		vi.mocked(reads.is_other_ship_running).mockReturnValue(true)
		vi.mocked(reads.final_round).mockReturnValue('owed')

		const input = { is_settled: false, labels: [NEEDS_DECISION_LABEL] }
		const state = await run_step_evidence.resolve(reads, input)

		expect(state).toMatchObject({ wait: 'park', review: 'owed', evidence: run_step.WAIT })
	})
})

describe('run_step_evidence.resolve — an issue-keyed record', () => {
	it('answers no evidence where neither the gate nor a review stands here', async () => {
		vi.mocked(reads.is_gated).mockResolvedValue(false)

		expect(await resolve()).toMatchObject({ evidence: undefined })
	})

	it('answers the gate beside a reviewed tree standing here', async () => {
		vi.mocked(reads.is_gated).mockResolvedValue(false)
		vi.mocked(reads.is_reviewed).mockResolvedValue(true)

		expect(await resolve()).toMatchObject({ evidence: run_step.GATE })
	})
})

describe('run_step_evidence.resolve — a settled stage', () => {
	it('reads neither evidence nor a pull request', async () => {
		const state = await run_step_evidence.resolve(reads, { is_settled: true, labels: [] })

		expect(state).toMatchObject({ evidence: undefined, pull_request: 'none' })
		expect(reads.is_pr_open).not.toHaveBeenCalled()
		expect(reads.is_own_branch).not.toHaveBeenCalled()
	})
})

describe('run_step_evidence.resolve — an open pull request', () => {
	beforeEach(() => {
		vi.mocked(reads.is_pr_open).mockResolvedValue(true)
	})

	it('answers a returned one with its text and no evidence', async () => {
		vi.mocked(reads.returned).mockResolvedValue(RED)

		const state = await resolve()

		expect(state.pull_request).toStrictEqual({ returned: RED })
		expect(state.evidence).toBeUndefined()
	})

	it('answers open with a warning where the returned read fails', async () => {
		const warn_spy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

		vi.mocked(reads.returned).mockRejectedValue(new Error(FAILURE))

		expect(await resolve()).toMatchObject({ pull_request: 'open', evidence: undefined })
		expect(warn_spy).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(FAILURE))
	})
})

describe('run_step_evidence.park_of', () => {
	it('names the park label, and none on an unparked issue', () => {
		expect(run_step_evidence.park_of([NEEDS_DECISION_LABEL])).toBe(NEEDS_DECISION_LABEL)
		expect(run_step_evidence.park_of(['run:lane'])).toBeUndefined()
	})
})
