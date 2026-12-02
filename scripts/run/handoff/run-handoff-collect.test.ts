import { lane_child_record } from '#scripts/lane/lane-child-record'
import { lane_handoff } from '#scripts/lane/lane-handoff'
import { lane_registry, type LaneInfo } from '#scripts/lane/lane-registry'
import { run_merge_collect } from '#scripts/run/merge/run-merge-collect'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_handoff_collect } from './run-handoff-collect'

// joshuafolkken/kit#9336: a `run:handoff fullrun` lane's merge was never collected — no `backlogrun`
// parent waits on it. The detached collector waits for the child and its ship, then collects the lane.

vi.mock('#scripts/lane/lane-child-record', () => ({ lane_child_record: { live_pids: vi.fn() } }))
vi.mock('#scripts/lane/lane-handoff', () => ({ lane_handoff: { is_ship_running: vi.fn() } }))
vi.mock('#scripts/lane/lane-registry', () => ({ lane_registry: { find_open_lane: vi.fn() } }))
vi.mock('#scripts/run/merge/run-merge-collect', () => ({
	run_merge_collect: { collect_handed: vi.fn() },
}))

const ISSUE = '9336'
const LANE: LaneInfo = {
	issue: ISSUE,
	branch: `${ISSUE}-lane`,
	directory: `/lanes/${ISSUE}`,
	seat: 1,
	development_port: undefined,
	preview_port: undefined,
	output: undefined,
	is_stranded: false,
}

const sleeper = vi.fn(async () => {
	await Promise.resolve()
})

beforeEach(() => {
	sleeper.mockClear()
	vi.mocked(lane_child_record.live_pids).mockReturnValue([])
	vi.mocked(lane_handoff.is_ship_running).mockReturnValue(false)
	vi.mocked(lane_registry.find_open_lane).mockResolvedValue(LANE)
})

describe('run_handoff_collect.collect', () => {
	it('collects the open lane after two idle reads in a row', async () => {
		await run_handoff_collect.collect(ISSUE, sleeper)

		expect(sleeper).toHaveBeenCalledTimes(1)
		expect(run_merge_collect.collect_handed).toHaveBeenCalledWith(LANE)
	})

	it('waits while the child lives, then while its detached ship runs', async () => {
		vi.mocked(lane_child_record.live_pids).mockReturnValueOnce([42]).mockReturnValueOnce([42])
		vi.mocked(lane_handoff.is_ship_running).mockReturnValueOnce(true)

		await run_handoff_collect.collect(ISSUE, sleeper)

		expect(sleeper).toHaveBeenCalledTimes(4)
		expect(run_merge_collect.collect_handed).toHaveBeenCalledTimes(1)
	})

	it('collects nothing when the lane is already closed', async () => {
		vi.mocked(lane_registry.find_open_lane).mockResolvedValue(undefined)

		await run_handoff_collect.collect(ISSUE, sleeper)

		expect(run_merge_collect.collect_handed).not.toHaveBeenCalled()
	})
})
