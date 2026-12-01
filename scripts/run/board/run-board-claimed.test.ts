import { describe, expect, it } from 'vitest'
import { run_board_claimed } from './run-board-claimed'
import { run_board_fixture } from './run-board-fixture'
import type { LocalRead } from './run-board-read'

// joshuafolkken/kit#9263: a run's start moves at its claim, and the two starts are still one run's.

const { LOCAL, START } = run_board_fixture
const { is_claim_of } = run_board_claimed
const ISSUE = 9
const OTHER_ISSUE = 10
const CLAIM_MS = START + 60_000
const RUN: LocalRead = {
	...LOCAL,
	run_name: `fullrun ${String(ISSUE)}`,
	scope: { ...LOCAL.scope, issues: [ISSUE] },
}
const STARTING: LocalRead = { ...RUN, starting_single: ISSUE }
const CLAIMED: LocalRead = { ...RUN, started_ms: CLAIM_MS }

describe('run_board_claimed.is_claim_of', () => {
	it('takes the claimed run as the one read as starting', () => {
		expect(is_claim_of(STARTING, CLAIMED)).toBe(true)
		expect(is_claim_of(STARTING, { ...CLAIMED, started_ms: START })).toBe(true)
	})

	it('takes no run as a claim where none was read as starting', () => {
		expect(is_claim_of(undefined, CLAIMED)).toBe(false)
		expect(is_claim_of(RUN, CLAIMED)).toBe(false)
	})

	it.each<[string, LocalRead]>([
		['a run still starting', { ...CLAIMED, starting_single: ISSUE }],
		['a backlogrun', { ...CLAIMED, run_name: undefined }],
		['another issue', { ...CLAIMED, scope: { ...CLAIMED.scope, issues: [OTHER_ISSUE] } }],
		['an older run of the same issue', { ...CLAIMED, started_ms: START - 1 }],
	])('does not take %s as a claim', (_name, next) => {
		expect(is_claim_of(STARTING, next)).toBe(false)
	})
})
