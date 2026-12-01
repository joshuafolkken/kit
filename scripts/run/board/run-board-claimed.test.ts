import { describe, expect, it } from 'vitest'
import { run_board_claimed } from './run-board-claimed'
import { run_board_fixture } from './run-board-fixture'
import type { LocalRead } from './run-board-read'

// joshuafolkken/kit#9263: a starting run's start moves, and the two starts are still one run's.

const { LOCAL, START } = run_board_fixture
const { has_start_moved } = run_board_claimed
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

describe('run_board_claimed.has_start_moved', () => {
	it.each<[string, LocalRead]>([
		['claimed since', CLAIMED],
		['claimed at its start', { ...CLAIMED, started_ms: START }],
		['still starting, its first process gone', { ...CLAIMED, starting_single: ISSUE }],
	])('takes a run %s as the one read as starting', (_name, next) => {
		expect(has_start_moved(STARTING, next)).toBe(true)
	})

	it('takes no run as moved where none was read as starting', () => {
		expect(has_start_moved(undefined, CLAIMED)).toBe(false)
		expect(has_start_moved(RUN, CLAIMED)).toBe(false)
	})

	it.each<[string, LocalRead]>([
		['a backlogrun', { ...CLAIMED, run_name: undefined }],
		['another issue', { ...CLAIMED, scope: { ...CLAIMED.scope, issues: [OTHER_ISSUE] } }],
		['an older run of the same issue', { ...CLAIMED, started_ms: START - 1 }],
	])('does not take %s as the starting run', (_name, next) => {
		expect(has_start_moved(STARTING, next)).toBe(false)
	})
})
