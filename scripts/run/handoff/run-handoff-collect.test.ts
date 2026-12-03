import { lane_handoff } from '#scripts/lane/lane-handoff'
import { lane_reap } from '#scripts/lane/lane-reap'
import { run_merge_collect } from '#scripts/run/merge/run-merge-collect'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_handoff_collect } from './run-handoff-collect'

// joshuafolkken/kit#9336: a `run:handoff fullrun` lane's merge was never collected — no `backlogrun`
// parent waits on it. The detached collector waits for the child and its ship, then collects the lane.

vi.mock('#scripts/lane/lane-reap', () => ({ lane_reap: { is_child_running: vi.fn() } }))
vi.mock('#scripts/lane/lane-handoff', () => ({ lane_handoff: { is_ship_running: vi.fn() } }))
vi.mock('#scripts/run/merge/run-merge-collect', () => ({
	run_merge_collect: { collect_handed: vi.fn() },
}))

const ISSUE = '9336'

const sleeper = vi.fn(async () => {
	await Promise.resolve()
})

beforeEach(() => {
	sleeper.mockClear()
	vi.mocked(lane_reap.is_child_running).mockReturnValue(false)
	vi.mocked(lane_handoff.is_ship_running).mockReturnValue(false)
})

describe('run_handoff_collect.collect', () => {
	// By issue: a `run:tidy` sweep may already have closed the merged lane, writing no `merge` event.
	it('collects the child after two idle reads in a row, whether or not its lane is open', async () => {
		await run_handoff_collect.collect(ISSUE, sleeper)

		expect(sleeper).toHaveBeenCalledTimes(1)
		expect(run_merge_collect.collect_handed).toHaveBeenCalledWith(ISSUE)
	})

	// A child `lane:restart` started is in no pid record; `is_child_running` still reads it.
	it('waits while a child runs, then while its detached ship runs', async () => {
		vi.mocked(lane_reap.is_child_running).mockReturnValueOnce(true).mockReturnValueOnce(true)
		vi.mocked(lane_handoff.is_ship_running).mockReturnValueOnce(true)

		await run_handoff_collect.collect(ISSUE, sleeper)

		expect(lane_reap.is_child_running).toHaveBeenCalledWith(ISSUE)
		expect(sleeper).toHaveBeenCalledTimes(4)
		expect(run_merge_collect.collect_handed).toHaveBeenCalledTimes(1)
	})
})
